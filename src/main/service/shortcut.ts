/**
 * DesktopShortcut (§4.4) — create a "DSH-Launcher" shortcut on the user's
 * desktop pointing at the current executable. Windows writes a `.lnk` via the
 * WScript.Shell COM object through PowerShell (no native addon needed);
 * macOS/Linux are deferred to a later phase (see design doc §4.4).
 */

import { spawnSync } from 'node:child_process'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { ShortcutResult } from '../../shared/types/ipc/index.ts'
import type { Locale } from '../../shared/types/i18n.ts'
import { translate } from '../../shared/i18n/index.ts'

export function desktopShortcutPath(): string {
  return join(homedir(), 'Desktop', 'DSH-Launcher.lnk')
}

/** Quote a value for embedding inside a single-quoted PowerShell string. */
const psQuote = (value: string): string => value.replace(/'/g, "''")

/**
 * Create a desktop shortcut targeting `target` (usually `process.execPath`).
 * @returns the outcome, never throws.
 */
export function createShortcut(target: string, shortcutPath: string = desktopShortcutPath(), locale: Locale = 'zh-CN'): ShortcutResult {
  if (process.platform !== 'win32') {
    return { ok: false, path: shortcutPath, detail: translate(locale, 'shortcut.winOnly') }
  }

  const script = [
    '$ws = New-Object -ComObject WScript.Shell',
    `$sc = $ws.CreateShortcut('${psQuote(shortcutPath)}')`,
    `$sc.TargetPath = '${psQuote(target)}'`,
    '$sc.Description = \'DSH-Launcher\'',
    '$sc.Save()',
  ].join('; ')

  const res = spawnSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', script],
    { windowsHide: true, stdio: ['ignore', 'ignore', 'ignore'] },
  )

  if (res.error) {
    return { ok: false, path: shortcutPath, detail: translate(locale, 'shortcut.failed', { msg: res.error.message }) }
  }
  if (res.status !== 0) {
    return { ok: false, path: shortcutPath, detail: translate(locale, 'shortcut.failedExit', { code: res.status ?? -1 }) }
  }
  return { ok: true, path: shortcutPath, detail: translate(locale, 'shortcut.ok') }
}
