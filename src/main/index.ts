/**
 * Electron main process — boots the window + tray, owns the Lifecycle service,
 * and exposes start/stop/config over IPC. The heavy lifting (spawn, probe,
 * kill-tree) lives in `src/main/service/*` and is shared with the headless CLI.
 */

import { app, BrowserWindow, Tray, Menu, dialog, ipcMain, shell, nativeImage } from 'electron'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mkdirSync, writeFileSync } from 'node:fs'
import { loadConfig, isConfigured, DEFAULT_CONFIG, type LauncherConfig } from './service/config.ts'
import { createLogger, type Logger } from './service/log.ts'
import { Lifecycle } from './service/lifecycle.ts'
import { detectEnv } from './service/detectEnv.ts'
import { createShortcut, desktopShortcutPath } from './service/shortcut.ts'
import { translate, isLocale } from '@shared/i18n/index.ts'
import type { LifecycleState, StateSummary } from '@shared/types/ipc/index.ts'

/**
 * Tray icon (32×32 PNG) — the favicon whale rendered in the app accent blue
 * (#7199F2) so it stays visible on a dark Windows taskbar. Embedded as a data
 * URL so the bundle needs no external resource and stays relocatable. Regenerate
 * via `scripts/generate-icons.ps1`.
 */
const TRAY_ICON_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAKASURBVFhH7VYtTyRBEF158iQSeXIlEnk/AYnETQ85ce5wyDOE6V6zciXyJBKJRCKRM917CRLyqrt6aqpnYPYSSC7Zl1Q26amuelVdH7tY7LHH/4wfV38PqmZ7jF/9zbju57kL3/T5zqiv/RGcSKmdvzDWP9QuvJDY7ntxz4XH2oW1Pp+FqmkPz134bZx/yk6mxPqb4v66/crfjQt/xjIEH7UN9/p8QRHa0BaOpsSGFsYGNgSBSMI//Vq/fEE2kT2Qxpmx/lneWyCVOCycvCcgrJ4B0Sm92+KeC7f5QrVqlyMKs4WICxKV9UbraDG2O8sEkBatsKtoEihCrZNF1g4VhFb4RwGJqvGnfWDqKWy4H0ROBFK6jAt3VCSpULTxHWWdihHtSGco8IFjRk6VKiQYQDRopREHWeJ3PRvKTtLdksEOkAn9jVG77mTMaCJwh+8UMVrMdmfUdqIGipaT6CPcNvqbBCKIzhQJcuofBrqrdolfkEmt3becBjPVRsaQIit7OlU1ZyGe+ws6W7VLWZgFZM8y87eA0Toc070jUQex+Ky/ASltYwAy2E/AWQuERzZXNmoANqKd7gRn2Cec2XcD4zqAgblrFJHFJ9k27Ah3sYp5PHPxSmKjIMWUUhiCYa2jAQJclMaGDZwX9WG3l0QqP018rgIUiZxaI2s2VnvY8HqlrsDks97gKabWN0hG3bB5sxvSSM6TC8pyl+dipbf3p1TxtGL77E0K7tBgm5iGjFTJeSXHqOLbxTeVhuPciON7xKmSyUmoQY4mpp6SR9IfEsgp1ktuNgEgVvPI1PssAgz6lzS9jD6egETx7/jaH8Xz9jCfi4GDzpL6c1p7j0/HK4LnFKn4Sbz0AAAAAElFTkSuQmCC'

/**
 * Window icon (256×256 PNG) — the same favicon whale in the app accent blue
 * (#7199F2), used for the title bar / taskbar. Tinted blue so it stays visible
 * on a dark title bar. Embedded as a data URL so the bundle stays relocatable;
 * the packaged .exe uses `build/icon.ico` instead. Regenerate via
 * `scripts/generate-icons.ps1`.
 */
const WINDOW_ICON_DATA_URL =
  'data:image/png;base64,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'

// ESM main process has no `__dirname`; derive it from import.meta.url.
const __dirname = dirname(fileURLToPath(import.meta.url))

let mainWindow: BrowserWindow | null = null
let tray: Tray | null = null
let lifecycle: Lifecycle | null = null
let config!: LauncherConfig
let configDir!: string
let quitting = false
let currentState: LifecycleState = 'idle'

function stateSummary(): StateSummary {
  return {
    state: currentState,
    running: currentState === 'starting' || currentState === 'waiting-ready' || currentState === 'running',
    configured: isConfigured(config),
    port: config.port,
    url: config.url,
  }
}

function broadcast(channel: string, payload: unknown): void {
  mainWindow?.webContents.send(channel, payload)
}

/** Logger that writes to the terminal AND forwards to the renderer log panel. */
const logger: Logger = (() => {
  const base = createLogger()
  const forward = (line: string, stream: 'stdout' | 'stderr'): void => {
    broadcast('launcher:log', { line, stream, at: Date.now() })
  }
  return {
    debug: m => base.debug(m),
    info: m => { base.info(m); forward(m, 'stdout') },
    ok: m => { base.ok(m); forward(m, 'stdout') },
    warn: m => { base.warn(m); forward(m, 'stderr') },
    error: m => { base.error(m); forward(m, 'stderr') },
    child: stream => {
      const sink = base.child(stream)
      return line => { sink(line); forward(line, stream) }
    },
  }
})()

// ── Lifecycle wiring ────────────────────────────────────────────────────────

function handleState(state: LifecycleState): void {
  currentState = state
  broadcast('launcher:state', stateSummary())
  refreshTray()
}

function createLifecycle(): void {
  lifecycle = new Lifecycle({ config, logger, onState: handleState })
}

async function startHarness(): Promise<void> {
  if (!isConfigured(config)) {
    broadcast('launcher:state', stateSummary())
    return
  }
  await lifecycle?.start()
}

async function stopHarness(): Promise<void> {
  await lifecycle?.stop()
}

function persistConfig(data: Partial<LauncherConfig> = config): void {
  mkdirSync(configDir, { recursive: true })
  writeFileSync(join(configDir, 'config.json'), JSON.stringify(data, null, 2))
}

async function saveConfig(patch: Partial<LauncherConfig>): Promise<LauncherConfig> {
  const running = stateSummary().running
  const modeChanged = patch.launchMode !== undefined && patch.launchMode !== config.launchMode
  const merged = { ...config, ...patch }
  config = merged
  if (modeChanged) {
    // Let loadConfig re-derive command/cwd/shell for the new launch mode
    // instead of carrying over the previous mode's values.
    const { command: _command, cwd: _cwd, shell: _shell, ...clean } = merged
    persistConfig(clean)
  } else {
    persistConfig()
  }
  config = loadConfig(configDir) // re-validate and re-derive url/command
  if (!running) {
    // Hot-swap the backend only when the harness is stopped; otherwise the
    // change takes effect on the next start.
    createLifecycle()
  }
  broadcast('launcher:config', config)
  broadcast('launcher:state', stateSummary())
  refreshTray()
  return config
}

/** Reset to the factory (unconfigured) state; stops any running harness first. */
async function resetConfig(): Promise<LauncherConfig> {
  await lifecycle?.stop()
  config = { ...DEFAULT_CONFIG }
  persistConfig()
  config = loadConfig(configDir)
  createLifecycle()
  broadcast('launcher:config', config)
  broadcast('launcher:state', stateSummary())
  refreshTray()
  return config
}

// ── Window / tray / close behavior ──────────────────────────────────────────

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 920,
    height: 680,
    show: false,
    autoHideMenuBar: true,
    icon: nativeImage.createFromDataURL(WINDOW_ICON_DATA_URL),
    title: 'DSH-Launcher',
    webPreferences: {
      preload: join(__dirname, '../preload/index.mjs'),
      contextIsolation: true,
      nodeIntegration: false,
      // ESM preload scripts require the sandbox to be disabled.
      sandbox: false,
    },
  })

  win.on('ready-to-show', () => win.show())

  win.on('close', event => {
    if (!quitting) {
      event.preventDefault()
      void handleWindowClose(win)
    }
  })

  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })

  if (process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return win
}

async function handleWindowClose(win: BrowserWindow): Promise<void> {
  // First close without an explicit choice → ask and remember.
  if (config.closeBehavior === undefined) {
    const lang = config.language
    const { response } = await dialog.showMessageBox(win, {
      type: 'question',
      buttons: [translate(lang, 'settings.exit'), translate(lang, 'settings.tray')],
      defaultId: 1,
      cancelId: 1,
      title: translate(lang, 'dialog.closeTitle'),
      message: translate(lang, 'dialog.closeMessage'),
      detail: translate(lang, 'dialog.closeDetail'),
    })
    config.closeBehavior = response === 0 ? 'exit' : 'tray'
    persistConfig()
  }

  if (config.closeBehavior === 'exit') {
    void quitApp()
  } else {
    win.hide()
  }
}

function buildTrayMenu(): Menu {
  const running = stateSummary().running
  const lang = config.language
  return Menu.buildFromTemplate([
    { label: translate(lang, 'tray.open'), click: () => { mainWindow?.show(); mainWindow?.focus() } },
    { type: 'separator' },
    { label: translate(lang, 'home.start'), enabled: !running, click: () => void startHarness() },
    { label: translate(lang, 'home.stop'), enabled: running, click: () => void stopHarness() },
    { type: 'separator' },
    { label: translate(lang, 'tray.quit'), click: () => void quitApp() },
  ])
}

function refreshTray(): void {
  tray?.setContextMenu(buildTrayMenu())
}

function createTray(): void {
  const icon = nativeImage.createFromDataURL(TRAY_ICON_DATA_URL)
  tray = new Tray(icon)
  tray.setToolTip('DSH-Launcher')
  tray.setContextMenu(buildTrayMenu())
  tray.on('click', () => {
    mainWindow?.show()
    mainWindow?.focus()
  })
}

// ── Quit (stop harness first, then exit) ────────────────────────────────────

async function quitApp(): Promise<void> {
  if (quitting) return
  quitting = true
  if (config.onClose !== 'detach') {
    await lifecycle?.stop()
  }
  app.quit()
}

// ── IPC ─────────────────────────────────────────────────────────────────────

function registerIpc(): void {
  ipcMain.handle('launcher:get-state', () => stateSummary())
  ipcMain.handle('launcher:get-config', () => config)
  ipcMain.handle('launcher:save-config', (_event, patch: Partial<LauncherConfig>) => saveConfig(patch))
  ipcMain.handle('launcher:reset-config', () => resetConfig())
  ipcMain.handle('launcher:start', () => startHarness())
  ipcMain.handle('launcher:stop', () => stopHarness())
  ipcMain.handle('launcher:detect-env', (_event, dshPath?: unknown, locale?: unknown) =>
    detectEnv(typeof dshPath === 'string' ? dshPath : '', isLocale(locale) ? locale : config.language),
  )
  ipcMain.handle('launcher:pick-directory', async () => {
    const title = translate(config.language, 'dialog.pickDirTitle')
    const result = mainWindow
      ? await dialog.showOpenDialog(mainWindow, { title, properties: ['openDirectory', 'createDirectory'] })
      : await dialog.showOpenDialog({ title, properties: ['openDirectory', 'createDirectory'] })
    if (result.canceled || result.filePaths.length === 0) return null
    return result.filePaths[0] ?? null
  })
  ipcMain.handle('launcher:create-shortcut', () =>
    createShortcut(process.execPath, desktopShortcutPath(), config.language),
  )
  ipcMain.handle('launcher:open-url', async (_event, url: string) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
      await shell.openExternal(url)
    }
  })
}

// ── Bootstrap ───────────────────────────────────────────────────────────────

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.show()
      mainWindow.focus()
    }
  })

  void app.whenReady().then(() => {
    configDir = app.getPath('userData')
    config = loadConfig(configDir)
    createLifecycle()
    registerIpc()
    mainWindow = createWindow()
    createTray()

    // Requirement: opening the app auto-starts when the config is complete.
    if (isConfigured(config) && config.autoStartOnLaunch) {
      void startHarness()
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createWindow()
      }
    })
  })
}

app.on('before-quit', event => {
  if (!quitting) {
    event.preventDefault()
    void quitApp()
  }
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
