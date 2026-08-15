<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { formatStateLabel } from '@shared/i18n/index.ts'
import { useI18n } from '@renderer/i18n/index.ts'
import type { StateSummary, LogEntry } from '@shared/types/ipc/index.ts'

const props = defineProps<{ state: StateSummary; logs: LogEntry[] }>()

const { t, locale } = useI18n()

const logEl = ref<HTMLPreElement | null>(null)
const busy = ref(false)

const running = computed(() => props.state.running)
const configured = computed(() => props.state.configured)
const stateLabel = computed(() => formatStateLabel(props.state.state, locale.value))

// Keep the log pinned to the bottom as new lines arrive.
watch(
  () => props.logs.length,
  async () => {
    await nextTick()
    if (logEl.value) logEl.value.scrollTop = logEl.value.scrollHeight
  },
)

const start = async (): Promise<void> => {
  busy.value = true
  try {
    await window.api.start()
  } finally {
    busy.value = false
  }
}

const stop = async (): Promise<void> => {
  busy.value = true
  try {
    await window.api.stop()
  } finally {
    busy.value = false
  }
}

const openUrl = (): void => {
  if (props.state.url) void window.api.openUrl(props.state.url)
}
</script>

<template>
  <div class="view home">
    <header class="home__header">
      <span class="badge" :data-state="state.state">{{ stateLabel }}</span>
    </header>

    <section class="card info">
      <div class="row between">
        <div>
          <div class="muted">{{ t('home.target') }}</div>
          <code v-if="configured" class="url">{{ state.url }}</code>
          <span v-else class="muted">{{ t('home.notConfigured') }}</span>
        </div>
        <button class="btn btn--ghost" :disabled="!configured || !state.url" @click="openUrl">{{ t('home.openWeb') }}</button>
      </div>
    </section>

    <section class="card controls">
      <button class="btn btn--primary" :disabled="running || !configured || busy" @click="start">{{ t('home.start') }}</button>
      <button class="btn btn--danger" :disabled="!running || busy" @click="stop">{{ t('home.stop') }}</button>
    </section>

    <section class="card log-card">
      <h2>{{ t('home.logs') }}</h2>
      <pre ref="logEl" class="log"><code>{{ logs.map(l => `[${l.stream === 'stderr' ? 'err' : 'out'}] ${l.line}`).join('\n') || t('home.noLogs') }}</code></pre>
    </section>
  </div>
</template>

<style scoped>
.home__header {
  display: flex;
  align-items: center;
  gap: 12px;
}
.home__header h1 {
  font-size: 20px;
  margin: 0;
}
.info code.url {
  font-size: 15px;
  background: var(--panel);
  padding: 3px 8px;
  border-radius: 6px;
}
.controls {
  display: flex;
  gap: 12px;
}
.log {
  background: #0d0f12;
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 12px;
  height: 260px;
  overflow: auto;
  font-size: 12px;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-all;
  margin: 0;
}
</style>
