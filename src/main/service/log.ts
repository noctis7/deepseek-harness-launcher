/**
 * Minimal timestamped, colorized console logger. Zero dependencies; color is
 * disabled automatically when stdout is not a TTY or `NO_COLOR` is set, so
 * redirecting the launcher's output to a file stays clean.
 */

export type LogLevel = 'debug' | 'info' | 'ok' | 'warn' | 'error'

const ANSI = {
  reset: '\u001b[0m',
  dim: '\u001b[2m',
  red: '\u001b[31m',
  green: '\u001b[32m',
  yellow: '\u001b[33m',
  blue: '\u001b[34m',
  magenta: '\u001b[35m',
  cyan: '\u001b[36m',
} as const

interface LevelStyle {
  label: string
  color: string
}

const LEVEL_STYLE: Record<LogLevel, LevelStyle> = {
  debug: { label: 'DBG ', color: ANSI.dim },
  info: { label: 'INFO', color: ANSI.cyan },
  ok: { label: ' OK ', color: ANSI.green },
  warn: { label: 'WARN', color: ANSI.yellow },
  error: { label: 'ERR ', color: ANSI.red },
}

export interface Logger {
  debug(message: string): void
  info(message: string): void
  ok(message: string): void
  warn(message: string): void
  error(message: string): void
  /**
   * Return a line sink that prefixes and forwards a DSH child-process stream.
   * stdout lines are tagged `[dsh]`, stderr lines `[dsh:err]`.
   */
  child(stream: 'stdout' | 'stderr'): (line: string) => void
}

function timestamp(): string {
  const d = new Date()
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

export function createLogger(out: NodeJS.WriteStream = process.stdout): Logger {
  const color = out.isTTY === true && !process.env.NO_COLOR
  const wrap = (code: string, text: string): string => (color ? `${code}${text}${ANSI.reset}` : text)

  const emit = (level: LogLevel, message: string): void => {
    const { label, color: levelColor } = LEVEL_STYLE[level]
    out.write(`${wrap(ANSI.dim, timestamp())} ${wrap(levelColor, label)} ${message}\n`)
  }

  return {
    debug: message => emit('debug', message),
    info: message => emit('info', message),
    ok: message => emit('ok', message),
    warn: message => emit('warn', message),
    error: message => emit('error', message),
    child(stream) {
      const tag = stream === 'stderr' ? 'dsh:err' : 'dsh'
      const tagColor = stream === 'stderr' ? ANSI.yellow : ANSI.blue
      const prefix = `${wrap(ANSI.dim, timestamp())} ${wrap(tagColor, `[${tag}]`)} `
      return (line: string): void => {
        out.write(`${prefix}${line}\n`)
      }
    },
  }
}
