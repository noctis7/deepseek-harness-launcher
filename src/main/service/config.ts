/**
 * ConfigLoader — read the launcher config, merge defaults, validate, and
 * resolve paths. The config lives in a per-user directory (Electron passes
 * `app.getPath('userData')`; the headless CLI uses a platform default), so the
 * module no longer depends on `import.meta.url` (which would break inside a
 * bundled Electron main process).
 */

import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'
import type { LauncherConfig } from '../../shared/types/config.ts'

export type { LauncherConfig }

/**
 * Built-in commands per launch mode. Source mode invokes Node directly (no
 * `.cmd` shim → no shell, and the direct child IS the DSH process, keeping
 * lifecycle management precise). npm mode goes through `npx` on the published
 * package, which is a `.cmd` shim on Windows and therefore needs a shell.
 */
const SOURCE_COMMAND = ['node', 'apps/cli/lib/bin.js', 'web']
const NPM_COMMAND = ['npx', '@deepseek-ai/dsh', 'web']

export const DEFAULT_CONFIG: LauncherConfig = {
  launchMode: 'source',
  dshPath: '',
  command: [...SOURCE_COMMAND],
  cwd: '',
  shell: false,
  stdio: 'pipe',
  host: '127.0.0.1',
  port: 3080,
  url: '',
  autoOpen: true,
  readyTimeoutMs: 60_000,
  shutdownTimeoutMs: 8_000,
  onClose: 'stop',
  ensureBuilt: false,
  ensureBuildCommand: ['pnpm', 'run', 'build:web'],
  env: {},
  autoStartOnLaunch: true,
  language: 'zh-CN',
}

/**
 * True when the config has enough to launch DSH. `source` needs a checkout
 * directory, `npm` is always ready (npx fetches on demand), `custom` needs a
 * non-empty command.
 */
export function isConfigured(cfg: LauncherConfig): boolean {
  if (cfg.launchMode === 'source') return cfg.dshPath !== ''
  if (cfg.launchMode === 'npm') return true
  return cfg.command.length > 0
}

/** Per-user config directory (mirrors Electron's `userData` for the headless CLI). */
export function defaultConfigDir(): string {
  if (process.platform === 'win32') {
    const base = process.env.APPDATA ?? join(homedir(), 'AppData', 'Roaming')
    return join(base, 'DSH-Launcher')
  }
  return join(homedir(), '.config', 'dsh-launcher')
}

function stripFlag(command: string[], flag: string): string[] {
  const out: string[] = []
  for (let i = 0; i < command.length; i++) {
    const arg = command[i]
    if (arg === undefined) continue
    if (arg === flag) {
      i++ // skip its value
      continue
    }
    if (arg.startsWith(`${flag}=`)) continue
    out.push(arg)
  }
  return out
}

function assertValid(cfg: LauncherConfig): void {
  if (cfg.launchMode !== 'source' && cfg.launchMode !== 'npm' && cfg.launchMode !== 'custom') {
    throw new Error(`launcher: launchMode must be "source" | "npm" | "custom", got ${JSON.stringify(cfg.launchMode)}`)
  }
  if (typeof cfg.dshPath !== 'string') {
    throw new Error('launcher: dshPath must be a string')
  }
  if (!Number.isInteger(cfg.port) || cfg.port < 1 || cfg.port > 65_535) {
    throw new Error(`launcher: invalid port ${JSON.stringify(cfg.port)}; expected an integer 1..65535`)
  }
  if (!Number.isFinite(cfg.readyTimeoutMs) || cfg.readyTimeoutMs <= 0) {
    throw new Error('launcher: readyTimeoutMs must be a positive number')
  }
  if (!Number.isFinite(cfg.shutdownTimeoutMs) || cfg.shutdownTimeoutMs <= 0) {
    throw new Error('launcher: shutdownTimeoutMs must be a positive number')
  }
  if (cfg.onClose !== 'stop' && cfg.onClose !== 'detach') {
    throw new Error(`launcher: onClose must be "stop" or "detach", got ${JSON.stringify(cfg.onClose)}`)
  }
  if (cfg.stdio !== 'pipe' && cfg.stdio !== 'inherit') {
    throw new Error(`launcher: stdio must be "pipe" or "inherit", got ${JSON.stringify(cfg.stdio)}`)
  }
  if (cfg.closeBehavior !== undefined && cfg.closeBehavior !== 'exit' && cfg.closeBehavior !== 'tray') {
    throw new Error(`launcher: closeBehavior must be "exit" or "tray", got ${JSON.stringify(cfg.closeBehavior)}`)
  }
  if (cfg.language !== 'zh-CN' && cfg.language !== 'en-US') {
    throw new Error(`launcher: language must be "zh-CN" or "en-US", got ${JSON.stringify(cfg.language)}`)
  }
  if (!Array.isArray(cfg.command) || cfg.command.some(a => typeof a !== 'string' || a.length === 0)) {
    throw new Error('launcher: command must be an array of non-empty strings')
  }
  if (!Array.isArray(cfg.ensureBuildCommand) || cfg.ensureBuildCommand.some(a => typeof a !== 'string' || a.length === 0)) {
    throw new Error('launcher: ensureBuildCommand must be an array of non-empty strings')
  }
  if (cfg.env === null || typeof cfg.env !== 'object' || Array.isArray(cfg.env)) {
    throw new Error('launcher: env must be an object of string values')
  }
}

/**
 * Load and validate the config.
 * @param configDir - directory containing `config.json` (defaults to the
 *   per-user config dir). The `DSH_LAUNCHER_CONFIG` env var overrides with an
 *   exact file path (relative paths resolve against `configDir`).
 */
export function loadConfig(configDir: string = defaultConfigDir()): LauncherConfig {
  const override = process.env.DSH_LAUNCHER_CONFIG
  const configPath = override
    ? (isAbsolute(override) ? override : resolve(configDir, override))
    : join(configDir, 'config.json')

  let user: Partial<LauncherConfig> = {}
  try {
    user = JSON.parse(readFileSync(configPath, 'utf8')) as Partial<LauncherConfig>
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code
    if (code !== 'ENOENT') {
      throw new Error(`launcher: cannot parse ${configPath}: ${(err as Error).message}`)
    }
    // No config file → run entirely on defaults.
  }

  const cfg: LauncherConfig = { ...DEFAULT_CONFIG, ...user }

  // Backward compat: a Phase 1 config only carries command/cwd. Infer the mode
  // from what is present so old config files keep working unchanged.
  if (user.launchMode === undefined) {
    if (typeof user.dshPath === 'string' && user.dshPath !== '') {
      cfg.launchMode = 'source'
    } else if (typeof user.cwd === 'string' && user.cwd !== '') {
      cfg.launchMode = 'source'
      cfg.dshPath = user.cwd
    } else {
      cfg.launchMode = 'source'
    }
  }

  // Derive command/cwd/shell from the launch mode. `source` uses a Node
  // invocation of the local checkout; `npm` goes through `npx`; `custom` keeps
  // whatever the user typed.
  cfg.dshPath = typeof cfg.dshPath === 'string' ? cfg.dshPath : ''
  if (cfg.launchMode === 'source') {
    cfg.cwd = cfg.dshPath
    cfg.shell = false
    if (user.command === undefined) cfg.command = [...SOURCE_COMMAND]
  } else if (cfg.launchMode === 'npm') {
    cfg.cwd = ''
    cfg.shell = process.platform === 'win32'
    if (user.command === undefined) cfg.command = [...NPM_COMMAND]
  }
  // custom: command/cwd/shell stay as the user supplied them.

  // Empty command means "use the built-in default".
  if (!Array.isArray(cfg.command) || cfg.command.length === 0) {
    cfg.command = [...DEFAULT_CONFIG.command]
  }
  if (!Array.isArray(cfg.ensureBuildCommand) || cfg.ensureBuildCommand.length === 0) {
    cfg.ensureBuildCommand = [...DEFAULT_CONFIG.ensureBuildCommand]
  }

  assertValid(cfg)

  // Empty cwd stays empty — it signals "not yet configured" (the GUI shows the
  // first-run wizard). A relative cwd resolves against the config directory.
  cfg.cwd = cfg.cwd === '' || cfg.cwd == null
    ? ''
    : (isAbsolute(cfg.cwd) ? cfg.cwd : resolve(configDir, cfg.cwd))

  // Keep dshPath in sync with the resolved cwd so the wizard/settings show the
  // canonical absolute directory.
  if (cfg.launchMode === 'source') cfg.dshPath = cfg.cwd

  if (cfg.url === '' || cfg.url == null) {
    cfg.url = `http://${cfg.host}:${cfg.port}`
  }

  // The readiness probe and the server must agree on host/port, so strip any
  // user-supplied --host/--port and append our own authoritative values.
  cfg.command = [...stripFlag(stripFlag(cfg.command, '--port'), '--host'), '--host', cfg.host, '--port', String(cfg.port)]

  return cfg
}
