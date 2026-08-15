/**
 * Process Driver (§4.3) — spawn the DSH command, forward its stdout/stderr
 * line by line, and expose graceful/force stop plus an exit promise.
 */

import { spawn, type ChildProcess, type StdioOptions } from 'node:child_process'

export type LogStream = 'stdout' | 'stderr'

export interface ProcessDriverOptions {
  command: string[]
  cwd: string
  shell: boolean
  stdio: 'pipe' | 'inherit'
  env: NodeJS.ProcessEnv
  onLog: (line: string, stream: LogStream) => void
  onExit: (code: number | null, signal: string | null) => void
}

export class ProcessDriver {
  private child: ChildProcess | undefined
  private exited = false
  private exitCode: number | null = null
  private exitSignal: string | null = null
  private readonly opts: ProcessDriverOptions

  constructor(opts: ProcessDriverOptions) {
    this.opts = opts
  }

  get pid(): number | undefined {
    return this.child?.pid
  }

  get running(): boolean {
    return this.child !== undefined && !this.exited
  }

  get lastExitCode(): number | null {
    return this.exitCode
  }

  start(): void {
    const { command, cwd, shell, stdio, env } = this.opts
    const cmd = command[0]
    if (cmd === undefined) {
      throw new Error('cannot start: command is empty')
    }
    // POSIX: a detached child gets its own process group so kill(-pid) reaches
    // every descendant. Windows uses taskkill /T /F instead.
    const detached = process.platform !== 'win32'
    const stdioOptions: StdioOptions = stdio === 'inherit'
      ? ['ignore', 'inherit', 'inherit']
      : ['ignore', 'pipe', 'pipe']

    const child: ChildProcess = spawn(cmd, command.slice(1), {
      cwd,
      shell,
      detached,
      windowsHide: true,
      env,
      stdio: stdioOptions,
    })
    this.child = child

    child.once('error', (err: Error) => {
      this.opts.onLog(`failed to start: ${err.message}`, 'stderr')
    })
    child.once('exit', (code: number | null, signal: NodeJS.Signals | null) => {
      this.exited = true
      this.exitCode = code
      this.exitSignal = signal
      this.opts.onExit(code, signal)
    })

    if (stdio === 'pipe') {
      this.pipeLines(child.stdout, 'stdout')
      this.pipeLines(child.stderr, 'stderr')
    }
  }

  /** Forward a byte stream as complete lines, preserving a trailing partial line. */
  private pipeLines(stream: NodeJS.ReadableStream | null, tag: LogStream): void {
    if (stream === null) return
    stream.setEncoding('utf8')
    let buffer = ''
    stream.on('data', (chunk: string) => {
      buffer += chunk
      let idx: number
      while ((idx = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, idx).replace(/\r$/, '')
        buffer = buffer.slice(idx + 1)
        if (line.length > 0) this.opts.onLog(line, tag)
      }
    })
    stream.on('end', () => {
      const tail = buffer.replace(/\r$/, '')
      if (tail.length > 0) this.opts.onLog(tail, tag)
    })
  }

  /**
   * Graceful stop: SIGINT (Ctrl+C). Real signal on POSIX, which DSH handles
   * (exit 130). On Windows, Node maps any signal to TerminateProcess of the
   * direct child — abrupt — so the lifecycle skips this and uses killTree.
   */
  gracefulStop(): void {
    if (this.child && !this.exited) {
      this.child.kill('SIGINT')
    }
  }

  /** Resolve `true` when the process exits within `timeoutMs`, else `false`. */
  waitForExit(timeoutMs: number): Promise<boolean> {
    if (this.exited || !this.child) return Promise.resolve(true)
    return new Promise<boolean>(resolve => {
      const timer = setTimeout(() => resolve(false), timeoutMs)
      this.child!.once('exit', () => {
        clearTimeout(timer)
        resolve(true)
      })
    })
  }
}
