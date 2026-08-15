/** IPC contract shared between main, preload and renderer. */
import type { LifecycleState } from '../lifecycle.ts'
import type { LauncherConfig } from '../config.ts'
import type { EnvReport } from '../env.ts'
import type { Locale } from '../i18n.ts'

export type { LifecycleState }

export interface StateSummary {
  state: LifecycleState
  running: boolean
  configured: boolean
  port: number
  url: string
}

export interface LogEntry {
  line: string
  stream: 'stdout' | 'stderr'
  at: number
}

export interface ShortcutResult {
  ok: boolean
  path: string
  detail: string
}

export interface LauncherApi {
  getState: () => Promise<StateSummary>
  getConfig: () => Promise<LauncherConfig>
  saveConfig: (patch: Partial<LauncherConfig>) => Promise<LauncherConfig>
  resetConfig: () => Promise<LauncherConfig>
  start: () => Promise<void>
  stop: () => Promise<void>
  detectEnv: (dshPath?: string, locale?: Locale) => Promise<EnvReport>
  pickDirectory: () => Promise<string | null>
  createShortcut: () => Promise<ShortcutResult>
  openUrl: (url: string) => Promise<void>
  onState: (callback: (state: StateSummary) => void) => () => void
  onLog: (callback: (entry: LogEntry) => void) => () => void
  onConfig: (callback: (config: LauncherConfig) => void) => () => void
}
