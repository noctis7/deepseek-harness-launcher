/**
 * Entry point — assemble the launcher, wire quit triggers (q / Ctrl+C /
 * SIGINT / SIGTERM), and run the lifecycle to completion.
 */

import readline from 'node:readline'
import { loadConfig } from './service/config.ts'
import { createLogger } from './service/log.ts'
import { Lifecycle } from './service/lifecycle.ts'

function watchForQuitKey(onQuit: () => void): void {
  const stdin = process.stdin
  if (stdin.isTTY && typeof stdin.setRawMode === 'function') {
    // Raw mode: a single keypress is delivered as data, and Ctrl+C arrives as
    // '\u0003' instead of a signal.
    try {
      stdin.setRawMode(true)
    } catch {
      // Not a real TTY; fall through to line mode.
    }
    stdin.resume()
    stdin.setEncoding('utf8')
    stdin.on('data', (key: string) => {
      if (key === 'q' || key === 'Q' || key === '\u0003') onQuit()
    })
  } else {
    // Non-TTY (piped/CI): accept a whole line.
    const rl = readline.createInterface({ input: stdin, terminal: false })
    rl.on('line', line => {
      const t = line.trim().toLowerCase()
      if (t === 'q' || t === 'quit' || t === 'exit') onQuit()
    })
  }
}

async function main(): Promise<void> {
  let cfg
  try {
    cfg = loadConfig()
  } catch (err) {
    console.error(`[launcher] ${(err as Error).message}`)
    process.exit(2)
  }

  const logger = createLogger()
  logger.info('DSH-Launcher (headless CLI)')
  logger.info(`target ${cfg.url} · onClose=${cfg.onClose} · stdio=${cfg.stdio}`)

  let lifecycle: Lifecycle | undefined
  const onState = (state: string, _detail?: string): void => {
    if (state === 'running') {
      const autoQuitMs = Number(process.env.DSH_LAUNCHER_AUTO_QUIT_MS ?? '')
      if (Number.isFinite(autoQuitMs) && autoQuitMs > 0) {
        setTimeout(() => lifecycle?.requestShutdown(0), autoQuitMs)
      }
    }
  }

  lifecycle = new Lifecycle({ config: cfg, logger, onState })

  const quit = (code: number): void => lifecycle?.requestShutdown(code)
  process.on('SIGINT', () => quit(130))
  process.on('SIGTERM', () => quit(0))
  watchForQuitKey(() => quit(0))

  const code = await lifecycle.run()

  // Restore the terminal before exiting (raw mode persists otherwise).
  if (typeof process.stdin.setRawMode === 'function' && process.stdin.isTTY) {
    try {
      process.stdin.setRawMode(false)
    } catch {
      // ignore
    }
  }
  process.exit(code)
}

void main()
