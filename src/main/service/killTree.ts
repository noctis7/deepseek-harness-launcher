/**
 * Cross-platform process-tree kill (§4.4, Phase 1). On Windows, `taskkill /T /F`
 * recursively terminates the whole descendant tree; on POSIX, the child runs
 * detached in its own process group, so `kill(-pid, SIGKILL)` reaches every
 * descendant.
 */

import { runSilent } from './run.ts'

export async function killTree(pid: number | undefined): Promise<void> {
  if (pid === undefined) return
  if (process.platform === 'win32') {
    // taskkill exits non-zero when the PID is already gone — that is success.
    await runSilent('taskkill', ['/PID', String(pid), '/T', '/F'])
  } else {
    try {
      process.kill(-pid, 'SIGKILL')
    } catch {
      // Process group already gone.
    }
  }
}
