/** Launcher config shape, shared between the backend and (potentially) the renderer. */
import type { Locale } from './i18n.ts'

export interface LauncherConfig {
  /**
   * How DSH is launched: `source` = a local checkout directory; `npm` = the
   * published package via `npx`; `custom` = a user-supplied command.
   */
  launchMode: 'source' | 'npm' | 'custom'
  /** DSH checkout directory (source mode only). Empty = "not yet configured". */
  dshPath: string
  /** Command that starts DSH. The launcher appends `--host`/`--port` on top. */
  command: string[]
  /** Working directory for the command. Empty = "not yet configured". */
  cwd: string
  /** Run the command through a shell (`pnpm`/`npx`/`npm` are .cmd shims on Windows). */
  shell: boolean
  /** How to attach the child's output: forward via logger, or pass through. */
  stdio: 'pipe' | 'inherit'
  /** Bind host passed to `dsh web --host`. */
  host: string
  /** Listen port passed to `dsh web --port` and probed for readiness. */
  port: number
  /** URL to open once ready. Empty = derived from host/port. */
  url: string
  /** Open the default browser once DSH is ready. */
  autoOpen: boolean
  /** Readiness-probe timeout, in ms. */
  readyTimeoutMs: number
  /** Graceful-shutdown wait before force-killing, in ms (must exceed DSH's 5s). */
  shutdownTimeoutMs: number
  /** stop = exiting stops DSH; detach = exiting leaves DSH running. */
  onClose: 'stop' | 'detach'
  /** Source mode: build the frontend first if its dist is missing. */
  ensureBuilt: boolean
  /** Command run by `ensureBuilt`. */
  ensureBuildCommand: string[]
  /** Extra environment variables merged into the child's environment. */
  env: Record<string, string>
  /** Start DSH automatically when the app launches with a complete config. */
  autoStartOnLaunch: boolean
  /**
   * What clicking the window close button does. `exit` = quit the app (and stop
   * DSH per `onClose`); `tray` = hide to the system tray. `undefined` = ask the
   * user on the first close and remember the answer.
   */
  closeBehavior?: 'exit' | 'tray'
  /** UI language. Chosen in the first-run wizard, editable in Settings. */
  language: Locale
}
