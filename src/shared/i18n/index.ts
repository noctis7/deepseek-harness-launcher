/**
 * Lightweight in-house i18n (no third-party dependency). Shared between the
 * Electron main process (tray menu, native dialogs) and the renderer (Vue).
 */

import type { LifecycleState } from '../types/lifecycle.ts'
import type { Locale } from '../types/i18n.ts'
import { messages } from './messages.ts'
import type { MessageKey } from './messages.ts'

export type { Locale }
export type { MessageKey }
export { messages }

/** Narrow a runtime value to a supported locale. */
export const isLocale = (value: unknown): value is Locale =>
  value === 'zh-CN' || value === 'en-US'

/** Translate `key` for `locale`, substituting `{name}` placeholders from `params`. */
export const translate = (
  locale: Locale,
  key: MessageKey,
  params?: Record<string, string | number>,
): string => {
  const table = messages[locale] ?? messages['zh-CN']
  let text: string = table[key] ?? messages['zh-CN'][key] ?? key
  if (params) {
    for (const [name, value] of Object.entries(params)) {
      text = text.split(`{${name}}`).join(String(value))
    }
  }
  return text
}

const STATE_LABEL_KEYS: Record<LifecycleState, MessageKey> = {
  idle: 'state.idle',
  starting: 'state.starting',
  'waiting-ready': 'state.starting',
  running: 'state.running',
  stopping: 'state.stopping',
  failed: 'state.failed',
  'already-running': 'state.alreadyRunning',
}

/** Human-readable label for a lifecycle state, localized. */
export const formatStateLabel = (state: LifecycleState, locale: Locale = 'zh-CN'): string =>
  translate(locale, STATE_LABEL_KEYS[state])
