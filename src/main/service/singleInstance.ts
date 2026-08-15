/**
 * SingleInstance (§4.2) — a lock file in the system temp directory carrying
 * the owning launcher's PID, port and URL. A second launch with a live owner
 * just opens the existing URL and exits; a stale lock (dead PID) is stolen.
 */

import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

export interface LockData {
  pid: number
  port: number
  url: string
  startedAt: string
}

function lockFilePath(): string {
  return join(tmpdir(), 'dsh-launcher.lock')
}

function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (err) {
    // EPERM = the process exists but belongs to another user; still alive.
    return (err as NodeJS.ErrnoException).code === 'EPERM'
  }
}

export function readLock(): LockData | null {
  try {
    if (!existsSync(lockFilePath())) return null
    const parsed = JSON.parse(readFileSync(lockFilePath(), 'utf8')) as Partial<LockData>
    if (typeof parsed.pid === 'number' && typeof parsed.url === 'string') {
      return parsed as LockData
    }
    return null
  } catch {
    return null
  }
}

export type AcquireResult = 'acquired' | 'already-running'

export function tryAcquire(data: LockData): AcquireResult {
  const path = lockFilePath()
  const prev = readLock()
  if (prev !== null && isPidAlive(prev.pid)) {
    return 'already-running'
  }
  // Stale or absent → (re)write and own the lock.
  writeFileSync(path, JSON.stringify(data, null, 2))
  return 'acquired'
}

/** Delete the lock only if we still own it. */
export function release(data: LockData | undefined): void {
  if (data === undefined) return
  const path = lockFilePath()
  try {
    const cur = readLock()
    if (cur?.pid === data.pid) unlinkSync(path)
  } catch {
    // Best effort; a stale lock is detected and stolen on next launch anyway.
  }
}
