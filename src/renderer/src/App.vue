<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import type { StateSummary, LogEntry } from '@shared/types/ipc/index.ts'
import type { LauncherConfig } from '@shared/types/config.ts'
import { useI18n, setLocale } from './i18n/index.ts'
import WizardView from './components/WizardView.vue'
import HomeView from './components/HomeView.vue'
import SettingsView from './components/SettingsView.vue'

const { t } = useI18n()

const state = ref<StateSummary | null>(null)
const config = ref<LauncherConfig | null>(null)
const logs = ref<LogEntry[]>([])
const tab = ref<'home' | 'settings'>('home')

// Keep the global locale in sync with the persisted language (settings edits).
watch(() => config.value?.language, lang => {
  if (lang) setLocale(lang)
})

let offState: (() => void) | null = null
let offLog: (() => void) | null = null
let offConfig: (() => void) | null = null

const configured = computed(() => state.value?.configured ?? false)
const loaded = computed(() => state.value !== null && config.value !== null)

onMounted(async () => {
  state.value = await window.api.getState()
  config.value = await window.api.getConfig()
  offState = window.api.onState(s => {
    state.value = s
  })
  offLog = window.api.onLog(entry => {
    logs.value.push(entry)
    if (logs.value.length > 500) logs.value = logs.value.slice(-500)
  })
  offConfig = window.api.onConfig(c => {
    config.value = c
  })
})

onUnmounted(() => {
  offState?.()
  offLog?.()
  offConfig?.()
})
</script>

<template>
  <main class="app">
    <template v-if="!loaded">
      <p class="muted loading">{{ t('app.loading') }}</p>
    </template>

    <template v-else-if="!configured">
      <WizardView :config="config!" />
    </template>

    <template v-else>
      <div class="layout">
        <aside class="sidebar">
          <div class="sidebar__brand">DSH-Launcher</div>
          <nav class="sidebar__nav">
            <button :class="{ active: tab === 'home' }" @click="tab = 'home'">{{ t('nav.home') }}</button>
            <button :class="{ active: tab === 'settings' }" @click="tab = 'settings'">{{ t('nav.settings') }}</button>
          </nav>
        </aside>
        <section class="content">
          <HomeView v-if="tab === 'home'" :state="state!" :logs="logs" />
          <SettingsView v-else :config="config!" />
        </section>
      </div>
    </template>
  </main>
</template>

<style>
:root {
  color-scheme: dark;
  --bg: #14161a;
  --panel: #1d2026;
  --card: #1a1d23;
  --border: #2a2e35;
  --text: #e6e8eb;
  --muted: #8a8f98;
  --accent: #2563eb;
  --danger: #f87171;
  --ok: #4ade80;
}

* {
  box-sizing: border-box;
}

body {
  margin: 0;
  font-family: system-ui, -apple-system, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif;
  background: var(--bg);
  color: var(--text);
  font-size: 14px;
}

.app {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

h1 {
  font-size: 20px;
  margin: 0 0 4px;
}

h2 {
  font-size: 14px;
  margin: 0 0 10px;
  color: var(--muted);
  font-weight: 600;
}

.muted {
  color: var(--muted);
}

.loading {
  padding: 24px 20px;
}

.ok-text {
  color: var(--ok);
}

.error-text {
  color: var(--danger);
}

code {
  background: var(--panel);
  padding: 2px 6px;
  border-radius: 4px;
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  word-break: break-all;
}

.card {
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 16px;
  margin: 16px 0;
}

.view {
  margin-top: 8px;
}

/* First-run wizard stays a comfortable single column even though the app is wider now. */
.wizard {
  max-width: 760px;
  margin: 0 auto;
  padding: 24px 20px 48px;
}

.row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.row.between {
  justify-content: space-between;
}

.grow {
  flex: 1;
}

.input {
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 8px;
  color: var(--text);
  padding: 9px 12px;
  font-size: 14px;
  width: 100%;
}

.input.port {
  width: 120px;
}

.input:focus {
  outline: none;
  border-color: var(--accent);
}

select.input {
  width: auto;
  min-width: 200px;
}

.btn {
  padding: 9px 16px;
  border: 1px solid var(--border);
  border-radius: 8px;
  font-size: 14px;
  cursor: pointer;
  background: var(--panel);
  color: var(--text);
  white-space: nowrap;
}

.btn:hover {
  border-color: var(--muted);
}

.btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.btn--primary {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
}

.btn--primary:hover {
  filter: brightness(1.1);
}

.btn--danger {
  background: #b91c1c;
  border-color: #b91c1c;
  color: #fff;
}

.btn--danger-ghost {
  background: transparent;
  border-color: #7f1d1d;
  color: var(--danger);
}

.btn--ghost {
  background: transparent;
}

.badge {
  padding: 3px 12px;
  border-radius: 999px;
  font-size: 13px;
  background: #2a2e35;
  color: #aab;
}

.badge[data-state='running'] {
  background: #123b22;
  color: var(--ok);
}

.badge[data-state='failed'] {
  background: #3b1220;
  color: var(--danger);
}

.layout {
  height: 100vh;
  display: flex;
  align-items: stretch;
  overflow: hidden;
}

.sidebar {
  width: 200px;
  flex-shrink: 0;
  background: var(--panel);
  border-right: 1px solid var(--border);
  padding: 24px 16px;
}

.sidebar__brand {
  font-size: 18px;
  font-weight: 700;
  margin: 0 0 16px;
  padding: 0 4px;
}

.sidebar__nav {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.sidebar__nav button {
  text-align: left;
  background: transparent;
  border: none;
  color: var(--muted);
  padding: 10px 14px;
  font-size: 14px;
  cursor: pointer;
  border-radius: 8px;
}

.sidebar__nav button:hover {
  background: var(--border);
  color: var(--text);
}

.sidebar__nav button.active {
  background: var(--accent);
  color: #fff;
}

.content {
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
  padding: 24px 24px 48px;
}

/* Align the content heading with the sidebar brand. */
.content .view {
  margin-top: 0;
}
</style>
