/**
 * BrowserOpener (§4.6) — open the system default browser, zero dependencies.
 * Output is discarded; the browser itself launches detached.
 */

import { runSilent } from './run.ts'

export async function openBrowser(url: string): Promise<void> {
  let code: number
  if (process.platform === 'win32') {
    // `start` is a cmd builtin; the empty string argument becomes the empty
    // window title so `start` treats the URL as the thing to open.
    code = await runSilent('cmd', ['/c', 'start', '', url])
  } else if (process.platform === 'darwin') {
    code = await runSilent('open', [url])
  } else {
    code = await runSilent('xdg-open', [url])
  }
  if (code !== 0) {
    throw new Error(`browser command exited with code ${code}`)
  }
}
