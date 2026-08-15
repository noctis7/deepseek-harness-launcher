/**
 * Renderer-side i18n composable. A single module-level reactive locale is the
 * source of truth for the whole UI; changing it re-renders every component
 * that called `t` in its last render.
 */

import { ref, type Ref } from 'vue'
import { translate, type Locale, type MessageKey } from '@shared/i18n/index.ts'

/** Languages shown in the selector, each labelled in its own language. */
export const SUPPORTED_LOCALES: ReadonlyArray<{ value: Locale; native: string }> = [
  { value: 'zh-CN', native: '中文（简体）' },
  { value: 'en-US', native: 'English' },
]

const locale = ref<Locale>('zh-CN')

export const setLocale = (next: Locale): void => {
  if (next === 'zh-CN' || next === 'en-US') locale.value = next
}

export const currentLocale = (): Locale => locale.value

export interface I18n {
  locale: Ref<Locale>
  t: (key: MessageKey, params?: Record<string, string | number>) => string
}

export const useI18n = (): I18n => {
  const t = (key: MessageKey, params?: Record<string, string | number>): string =>
    translate(locale.value, key, params)
  return { locale, t }
}
