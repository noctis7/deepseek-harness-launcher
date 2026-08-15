/**
 * EnvironmentDetector (§4.5) — probe the prerequisites for launching DSH:
 * the system Node (DSH runs on the user's `node`, not Electron's embedded one),
 * pnpm (source-mode build), npx (npm-mode launch), plus a source-directory
 * sanity check. Used by the first-run wizard's "检测环境" button. Zero
 * dependencies; `spawnSync` keeps it synchronous and simple.
 */

import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { EnvReport, SourceDirCheck, ToolCheck } from '../../shared/types/env.ts'
import type { Locale } from '../../shared/types/i18n.ts'
import { translate } from '../../shared/i18n/index.ts'

/** DSH `engines.node`: `^22.19.0 || >=24.0.0`. */
interface Semver {
  major: number
  minor: number
}

function parseVersion(version: string): Semver | null {
  const m = /^v?(\d+)\.(\d+)/.exec(version.trim())
  if (!m) return null
  return { major: Number(m[1]), minor: Number(m[2]) }
}

function nodeMeetsRequirement(v: Semver): boolean {
  // ^22.19.0 (i.e. 22.19.x, not 22.0–22.18) OR any 24+.
  return (v.major === 22 && v.minor >= 19) || v.major >= 24
}

/** Run `command --version` and return its first stdout line, or null on failure. */
function runVersion(command: string): { version: string | null; error: string | null } {
  // Windows `.cmd`/`.exe` shims can't be spawned directly without a shell, so
  // route through cmd.exe (avoids `shell: true`, which trips Node's DEP0190).
  const res = process.platform === 'win32'
    ? spawnSync('cmd.exe', ['/c', command, '--version'], {
        encoding: 'utf8',
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'ignore'],
      })
    : spawnSync(command, ['--version'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      })
  if (res.error) return { version: null, error: res.error.message }
  if (res.status !== 0) return { version: null, error: `exit code ${res.status}` }
  const version = (res.stdout ?? '').trim().split(/\r?\n/)[0] ?? ''
  return version === '' ? { version: null, error: 'no output' } : { version, error: null }
}

const checkNode = (locale: Locale): ToolCheck => {
  const { version, error } = runVersion('node')
  if (version === null) {
    return {
      name: 'Node.js',
      ok: false,
      detail: error ?? translate(locale, 'detect.notFound'),
      hint: translate(locale, 'detect.nodeInstall'),
    }
  }
  const parsed = parseVersion(version)
  const ok = parsed !== null && nodeMeetsRequirement(parsed)
  return {
    name: 'Node.js',
    ok,
    detail: version,
    hint: ok ? undefined : translate(locale, 'detect.nodeUpgrade'),
  }
}

const checkCommand = (label: string, command: string, hint: string, locale: Locale): ToolCheck => {
  const { version, error } = runVersion(command)
  return {
    name: label,
    ok: version !== null,
    detail: version ?? error ?? translate(locale, 'detect.notFound'),
    hint: version === null ? hint : undefined,
  }
}

const checkSourceDir = (dshPath: string, locale: Locale): SourceDirCheck | null => {
  if (dshPath === '') return null
  const hasPackageJson = existsSync(join(dshPath, 'package.json'))
  const hasCliEntry = existsSync(join(dshPath, 'apps', 'cli', 'lib', 'bin.js'))
  const ok = hasPackageJson && hasCliEntry
  return {
    path: dshPath,
    ok,
    hasPackageJson,
    hasCliEntry,
    detail: ok
      ? translate(locale, 'detect.dirOk')
      : translate(locale, 'detect.dirInvalid', {
          pkg: hasPackageJson ? '✓' : '✗',
          cli: hasCliEntry ? '✓' : '✗',
        }),
  }
}

/** Full environment report, optionally validating a chosen source directory. */
export function detectEnv(dshPath = '', locale: Locale = 'zh-CN'): EnvReport {
  return {
    node: checkNode(locale),
    pnpm: checkCommand('pnpm', 'pnpm', translate(locale, 'detect.pnpmInstall'), locale),
    npx: checkCommand('npx', 'npx', translate(locale, 'detect.npxInstall'), locale),
    sourceDir: checkSourceDir(dshPath, locale),
    checkedAt: Date.now(),
  }
}
