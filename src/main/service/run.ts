/**
 * Run an external command to completion, discarding its output. Unlike
 * `execFile` (which forces piped stdio to capture output), this uses `spawn`
 * with `stdio: 'ignore'`, so no pipes are opened.
 */

import { spawn } from 'node:child_process'

export function runSilent(command: string, args: string[], windowsHide = true): Promise<number> {
  return new Promise<number>(resolve => {
    const child = spawn(command, args, { stdio: 'ignore', windowsHide })
    child.once('error', () => resolve(-1))
    child.once('exit', code => resolve(code ?? -1))
  })
}
