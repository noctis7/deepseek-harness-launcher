/**
 * Process Group / Job Object (§4.4) — Phase 2.
 *
 * Phase 1 covers only the orderly shutdown path (`taskkill /T /F`, see
 * kill-tree.ts). Phase 2 will assign the DSH child to a Windows Job Object
 * with `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE` so the kernel reclaims the whole
 * job even when the launcher is hard-killed (Task Manager, crash, or closing
 * the console window). On POSIX the `detached` process group + `kill(-pid)`
 * already gives the equivalent guarantee.
 */

export function attachToJobObject(_pid: number): void {
  // Not implemented in Phase 1.
}

export function jobObjectSupported(): boolean {
  return false
}
