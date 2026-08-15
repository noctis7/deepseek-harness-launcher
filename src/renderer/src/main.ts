import { createApp } from 'vue'
import App from './App.vue'
import { setLocale } from './i18n/index.ts'

// Resolve the persisted language before mounting so the first paint is already
// in the right locale (avoids a zh-CN flash for en-US users).
async function bootstrap(): Promise<void> {
  try {
    const config = await window.api.getConfig()
    setLocale(config.language)
  } catch {
    // Keep the zh-CN default if the IPC bridge is unavailable.
  }
  createApp(App).mount('#app')
}

void bootstrap()
