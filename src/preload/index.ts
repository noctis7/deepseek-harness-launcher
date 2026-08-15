/**
 * Preload bridge — exposes a minimal, typed API to the renderer via
 * `contextBridge`. The renderer never touches Node/Electron directly.
 */

import { contextBridge, ipcRenderer } from 'electron'
import type { IpcRendererEvent } from 'electron'
import type { LauncherApi, StateSummary, LogEntry } from '@shared/types/ipc/index.ts'
import type { EnvReport } from '@shared/types/env.ts'
import type { LauncherConfig } from '@shared/types/config.ts'

const api: LauncherApi = {
  getState: () => ipcRenderer.invoke('launcher:get-state'),
  getConfig: () => ipcRenderer.invoke('launcher:get-config'),
  saveConfig: patch => ipcRenderer.invoke('launcher:save-config', patch),
  resetConfig: () => ipcRenderer.invoke('launcher:reset-config'),
  start: () => ipcRenderer.invoke('launcher:start'),
  stop: () => ipcRenderer.invoke('launcher:stop'),
  detectEnv: (dshPath, locale) => ipcRenderer.invoke('launcher:detect-env', dshPath, locale),
  pickDirectory: () => ipcRenderer.invoke('launcher:pick-directory'),
  createShortcut: () => ipcRenderer.invoke('launcher:create-shortcut'),
  openUrl: url => ipcRenderer.invoke('launcher:open-url', url),
  onState: callback => {
    const listener = (_event: IpcRendererEvent, payload: StateSummary): void => callback(payload)
    ipcRenderer.on('launcher:state', listener)
    return () => ipcRenderer.removeListener('launcher:state', listener)
  },
  onLog: callback => {
    const listener = (_event: IpcRendererEvent, payload: LogEntry): void => callback(payload)
    ipcRenderer.on('launcher:log', listener)
    return () => ipcRenderer.removeListener('launcher:log', listener)
  },
  onConfig: callback => {
    const listener = (_event: IpcRendererEvent, payload: LauncherConfig): void => callback(payload)
    ipcRenderer.on('launcher:config', listener)
    return () => ipcRenderer.removeListener('launcher:config', listener)
  },
}

contextBridge.exposeInMainWorld('api', api)
