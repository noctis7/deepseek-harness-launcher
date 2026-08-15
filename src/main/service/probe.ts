/**
 * Readiness Probe (§4.5) — poll a loopback TCP port until it accepts a
 * connection, with a hard timeout and optional abort signal (used to stop
 * early when the child process dies before becoming ready).
 */

import { connect } from 'node:net'

/** Resolve whether a TCP port is currently accepting connections. */
export function probeOnce(host: string, port: number, timeoutMs = 1000): Promise<boolean> {
  return new Promise<boolean>(resolve => {
    const socket = connect({ host, port })
    let settled = false
    const done = (ok: boolean): void => {
      if (settled) return
      settled = true
      socket.destroy()
      resolve(ok)
    }
    socket.setTimeout(timeoutMs)
    socket.once('connect', () => done(true))
    socket.once('error', () => done(false))
    socket.once('timeout', () => done(false))
  })
}

export class ReadyTimeoutError extends Error {
  constructor(host: string, port: number, timeoutMs: number) {
    super(`DSH did not become ready on ${host}:${port} within ${timeoutMs}ms`)
    this.name = 'ReadyTimeoutError'
  }
}

export interface WaitReadyOptions {
  intervalMs?: number
  signal?: AbortSignal
  onTick?: (elapsedMs: number) => void
}

export async function waitUntilReady(
  host: string,
  port: number,
  timeoutMs: number,
  options: WaitReadyOptions = {},
): Promise<void> {
  const { intervalMs = 250, signal, onTick } = options
  const start = Date.now()
  for (;;) {
    if (signal?.aborted) throw new Error('aborted before ready')
    if (await probeOnce(host, port)) return
    if (signal?.aborted) throw new Error('aborted before ready')
    const elapsed = Date.now() - start
    if (elapsed >= timeoutMs) throw new ReadyTimeoutError(host, port, timeoutMs)
    onTick?.(elapsed)
    await new Promise(resolve => setTimeout(resolve, intervalMs))
  }
}
