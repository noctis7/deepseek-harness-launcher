/**
 * Lifecycle Manager — event-driven state machine orchestrating DSH:
 * single-instance lock → spawn → readiness probe → open browser → hold, then
 * orderly stop. Exposes idempotent `start()` / `stop()` for the GUI, plus a
 * one-shot `run()` convenience for the headless CLI.
 */

import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import type { LauncherConfig } from './config.ts'
import type { Logger } from './log.ts'
import type { LifecycleState } from '../../shared/types/lifecycle.ts'
import { ProcessDriver } from './processDriver.ts'
import { probeOnce, waitUntilReady } from './probe.ts'
import { killTree } from './killTree.ts'
import { attachToJobObject } from './jobObject.ts'
import { openBrowser } from './browser.ts'
import { release, tryAcquire, readLock } from './singleInstance.ts'
import type { LockData } from './singleInstance.ts'

export type { LifecycleState }

export interface LifecycleOptions {
  config: LauncherConfig
  logger: Logger
  onState?: (state: LifecycleState, detail?: string) => void
}

export class Lifecycle {
  private driver: ProcessDriver | undefined
  private lockData: LockData | undefined
  private state: LifecycleState = 'idle'
  private startPromise: Promise<boolean> | undefined
  private runResolve: ((code: number) => void) | undefined
  private readonly opts: LifecycleOptions

  constructor(opts: LifecycleOptions) {
    this.opts = opts
  }

  private get cfg(): LauncherConfig {
    return this.opts.config
  }

  private get logger(): Logger {
    return this.opts.logger
  }

  get currentState(): LifecycleState {
    return this.state
  }

  private setState(state: LifecycleState, detail?: string): void {
    this.state = state
    this.opts.onState?.(state, detail)
  }

  /**
   * Start DSH (idempotent). Resolves `true` once ready, `false` if it failed or
   * was already running elsewhere.
   */
  start(): Promise<boolean> {
    if (this.state === 'starting' || this.state === 'waiting-ready' || this.state === 'running') {
      return this.startPromise ?? Promise.resolve(true)
    }
    this.startPromise = this.doStart().finally(() => {
      this.startPromise = undefined
    })
    return this.startPromise
  }

  /** Stop DSH and return to `idle` (idempotent). Always stops, ignoring detach. */
  async stop(): Promise<void> {
    if (this.state === 'stopping' || this.state === 'idle') return
    this.setState('stopping')

    const cfg = this.cfg
    const logger = this.logger
    const driver = this.driver

    if (driver && driver.running) {
      if (process.platform === 'win32') {
        // Windows cannot deliver a console Ctrl+C to a child without native
        // code, so `taskkill /T /F` is the whole-tree stop (also reaches agent
        // shell jobs DSH may have spawned). If taskkill is unavailable, fall
        // back to terminating the direct child. See ARCHITECTURE.md §4.4.
        logger.info('stopping DSH process tree (taskkill /T /F)')
        await killTree(driver.pid)
        let gone = await driver.waitForExit(1_000)
        if (!gone) {
          logger.info('taskkill unavailable or incomplete; terminating DSH directly')
          driver.gracefulStop()
          gone = await driver.waitForExit(2_000)
        }
        if (!gone) logger.warn('DSH may still be running')
      } else {
        logger.info('sending SIGINT (graceful shutdown)...')
        driver.gracefulStop()
        const clean = await driver.waitForExit(cfg.shutdownTimeoutMs)
        if (clean) {
          logger.ok('DSH exited cleanly')
        } else {
          logger.warn(`graceful shutdown timed out after ${cfg.shutdownTimeoutMs}ms; force-killing process group`)
          await killTree(driver.pid)
          await driver.waitForExit(2_000)
        }
      }
    } else {
      logger.info('DSH is not running')
    }

    release(this.lockData)
    this.lockData = undefined
    this.driver = undefined
    this.setState('idle')
  }

  /** Headless convenience: start, then resolve `run()` with the exit code on stop. */
  requestShutdown(code = 0): void {
    void this.stop().then(() => this.runResolve?.(code))
  }

  async run(): Promise<number> {
    const ok = await this.start()
    if (!ok) return 1
    return new Promise<number>(resolve => {
      this.runResolve = resolve
    })
  }

  private async doStart(): Promise<boolean> {
    const cfg = this.cfg
    const logger = this.logger
    this.setState('starting')

    // Reset any state left by a previous run.
    this.driver = undefined
    this.lockData = undefined

    // 1. Single-instance lock.
    const lockData: LockData = {
      pid: process.pid,
      port: cfg.port,
      url: cfg.url,
      startedAt: new Date().toISOString(),
    }
    this.lockData = lockData

    if (tryAcquire(lockData) === 'already-running') {
      const prev = readLock()
      const url = prev?.url ?? cfg.url
      this.setState('already-running', url)
      logger.info(`another launcher is already running (pid ${prev?.pid ?? '?'}) on ${url}`)
      return false
    }

    // 2. Port already serving — e.g. a manually started DSH or an orphan.
    if (await probeOnce(cfg.host, cfg.port)) {
      this.setState('already-running', cfg.url)
      logger.info(`port ${cfg.host}:${cfg.port} is already serving`)
      release(this.lockData)
      this.lockData = undefined
      return false
    }

    // 3. Optional first-time frontend build (source mode).
    if (cfg.ensureBuilt) {
      this.ensureBuilt()
    }

    // 4. Spawn DSH.
    logger.info(`starting: ${cfg.command.join(' ')}`)
    logger.info(`working directory: ${cfg.cwd}`)

    const childExit = { code: null as number | null, signal: null as string | null, happened: false }
    const abort = new AbortController()

    const driver = new ProcessDriver({
      command: cfg.command,
      cwd: cfg.cwd,
      shell: cfg.shell,
      stdio: cfg.stdio,
      env: { ...process.env, ...cfg.env },
      onLog: (line, stream) => logger.child(stream)(line),
      onExit: (code, signal) => {
        childExit.code = code
        childExit.signal = signal
        childExit.happened = true
        abort.abort()
        if (this.state === 'stopping') return
        // Unexpected exit while running (post-ready): surface it.
        if (this.state === 'running') {
          logger.error(`DSH exited unexpectedly (code=${code}, signal=${signal})`)
          release(this.lockData)
          this.lockData = undefined
          this.driver = undefined
          this.setState('failed')
          this.runResolve?.(code ?? 1)
        }
        // During 'starting'/'waiting-ready' the probe loop below handles it.
      },
    })
    this.driver = driver

    try {
      driver.start()
    } catch (err) {
      logger.error(`failed to start DSH: ${(err as Error).message}`)
      release(this.lockData)
      this.lockData = undefined
      this.driver = undefined
      this.setState('failed')
      return false
    }

    // Phase 2: kernel-level orphan protection. No-op in Phase 1.
    attachToJobObject(driver.pid ?? 0)

    // 5. Readiness probe, aborting early if the child dies first.
    this.setState('waiting-ready')
    logger.info(`waiting for ${cfg.url} to become ready (timeout ${cfg.readyTimeoutMs}ms) ...`)
    const startedAt = Date.now()
    let lastProgress = 0
    try {
      await waitUntilReady(cfg.host, cfg.port, cfg.readyTimeoutMs, {
        signal: abort.signal,
        onTick: elapsed => {
          if (elapsed - lastProgress >= 5_000) {
            lastProgress = elapsed
            logger.info(`still waiting (${Math.round(elapsed / 1000)}s) ...`)
          }
        },
      })
    } catch (err) {
      if (childExit.happened) {
        logger.error(`DSH exited before becoming ready (code=${childExit.code}, signal=${childExit.signal})`)
      } else {
        logger.error(`readiness failed: ${(err as Error).message}`)
        await killTree(driver.pid)
      }
      release(this.lockData)
      this.lockData = undefined
      this.driver = undefined
      this.setState('failed')
      return false
    }

    const readyMs = Date.now() - startedAt
    logger.ok(`DSH is ready at ${cfg.url} (${readyMs}ms)`)

    // 6. Open the browser, then enter running.
    if (cfg.autoOpen) {
      await this.openBrowserSafe(cfg.url)
    }

    this.setState('running', cfg.url)
    if (childExit.happened) {
      // Died in the tiny window between readiness and running.
      release(this.lockData)
      this.lockData = undefined
      this.driver = undefined
      this.setState('failed')
      return false
    }
    return true
  }

  private async openBrowserSafe(url: string): Promise<void> {
    try {
      await openBrowser(url)
      this.logger.ok(`opened browser: ${url}`)
    } catch (err) {
      this.logger.warn(`could not open browser (${(err as Error).message}); open ${url} manually`)
    }
  }

  /** Run the configured build command when the frontend dist is missing. */
  private ensureBuilt(): void {
    const cfg = this.cfg
    const distIndex = join(cfg.cwd, 'apps', 'web', 'dist', 'index.html')
    if (existsSync(distIndex)) return
    this.logger.info(`frontend dist not found (${distIndex}); building...`)
    const buildCommand = cfg.ensureBuildCommand[0]
    if (buildCommand === undefined) {
      throw new Error('ensureBuildCommand is empty')
    }
    const result = spawnSync(buildCommand, cfg.ensureBuildCommand.slice(1), {
      cwd: cfg.cwd,
      env: { ...process.env, ...cfg.env },
      stdio: 'inherit',
      shell: process.platform === 'win32',
    })
    if (result.error) {
      throw new Error(`build command failed to start: ${result.error.message}`)
    }
    if (result.status !== 0) {
      throw new Error(`build command exited with code ${result.status}`)
    }
  }
}
