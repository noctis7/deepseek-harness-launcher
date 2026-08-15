/** Global `window.api` typing for the renderer; the types come from `@shared`. */

import type { LauncherApi } from '@shared/types/ipc/index.ts'

declare global {
  interface Window {
    api: LauncherApi
  }
}

export type { LauncherApi }
