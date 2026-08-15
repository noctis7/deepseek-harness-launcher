<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { LauncherConfig } from '@shared/types/config.ts'
import type { EnvReport } from '@shared/types/env.ts'
import type { Locale } from '@shared/types/i18n.ts'
import { useI18n, setLocale, SUPPORTED_LOCALES } from '@renderer/i18n/index.ts'

const props = defineProps<{ config: LauncherConfig }>()

const { t } = useI18n()

const language = ref<Locale>(props.config.language)
const launchMode = ref<'source' | 'npm' | 'custom'>(props.config.launchMode)
const dshPath = ref(props.config.dshPath)
const customCommand = ref(props.config.command.join(' '))
const port = ref(props.config.port)

const envReport = ref<EnvReport | null>(null)
const detecting = ref(false)
const saving = ref(false)
const error = ref('')

// Switch the whole UI immediately when the user picks a language.
watch(language, v => setLocale(v), { immediate: true })

// Keep the form in sync when the backend pushes a config change.
watch(() => props.config, cfg => {
  language.value = cfg.language
  launchMode.value = cfg.launchMode
  dshPath.value = cfg.dshPath
  customCommand.value = cfg.command.join(' ')
  port.value = cfg.port
})

const portValid = computed(() => Number.isInteger(port.value) && port.value >= 1 && port.value <= 65_535)

const canSubmit = computed(() => {
  if (!portValid.value) return false
  if (launchMode.value === 'source') return dshPath.value.trim() !== ''
  if (launchMode.value === 'npm') return true
  return customCommand.value.trim() !== ''
})

const sourceDirOk = computed(() => envReport.value?.sourceDir?.ok ?? false)
const npxOk = computed(() => envReport.value?.npx.ok ?? false)

const pickDirectory = async (): Promise<void> => {
  const picked = await window.api.pickDirectory()
  if (picked) dshPath.value = picked
}

const runDetect = async (): Promise<void> => {
  detecting.value = true
  try {
    envReport.value = await window.api.detectEnv(launchMode.value === 'source' ? dshPath.value.trim() : '', language.value)
  } finally {
    detecting.value = false
  }
}

const submit = async (): Promise<void> => {
  error.value = ''
  if (!canSubmit.value) return

  // Validate prerequisites before persisting so the user gets an early signal
  // instead of a failed start later.
  if (launchMode.value === 'source' && !sourceDirOk.value) {
    await runDetect()
    if (!sourceDirOk.value) {
      error.value = t('wizard.sourceDirInvalid')
      return
    }
  }
  if (launchMode.value === 'npm' && !npxOk.value) {
    await runDetect()
    if (!npxOk.value) {
      error.value = t('wizard.npxMissing')
      return
    }
  }

  saving.value = true
  try {
    const patch: Partial<LauncherConfig> = {
      launchMode: launchMode.value,
      port: port.value,
      autoStartOnLaunch: true,
      closeBehavior: props.config.closeBehavior ?? 'tray',
      language: language.value,
    }
    if (launchMode.value === 'source') {
      patch.dshPath = dshPath.value.trim()
    } else if (launchMode.value === 'custom') {
      patch.command = customCommand.value.trim().split(/\s+/).filter(Boolean)
    }
    await window.api.saveConfig(patch)
  } catch (err) {
    error.value = t('common.saveFailed', { msg: (err as Error).message })
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="view wizard">
    <h1>{{ t('wizard.title') }}</h1>
    <p class="muted">{{ t('wizard.subtitle') }}</p>

    <section class="card">
      <h2>{{ t('wizard.language') }}</h2>
      <label v-for="l in SUPPORTED_LOCALES" :key="l.value" class="radio">
        <input v-model="language" type="radio" :value="l.value" />
        <span><strong>{{ l.native }}</strong></span>
      </label>
    </section>

    <section class="card">
      <h2>{{ t('wizard.launchMode') }}</h2>
      <label class="radio">
        <input v-model="launchMode" type="radio" value="source" />
        <span>
          <strong>{{ t('wizard.modeSource') }}</strong>
          <small>{{ t('wizard.modeSourceDesc') }}</small>
        </span>
      </label>
      <label class="radio">
        <input v-model="launchMode" type="radio" value="npm" />
        <span>
          <strong>{{ t('wizard.modeNpm') }}</strong>
          <small>{{ t('wizard.modeNpmDesc') }}</small>
        </span>
      </label>
      <label class="radio">
        <input v-model="launchMode" type="radio" value="custom" />
        <span>
          <strong>{{ t('wizard.modeCustom') }}</strong>
          <small>{{ t('wizard.modeCustomDesc') }}</small>
        </span>
      </label>
    </section>

    <section v-if="launchMode === 'source'" class="card">
      <h2>{{ t('wizard.dshPath') }}</h2>
      <div class="row">
        <input v-model="dshPath" class="input grow" :placeholder="t('wizard.dshPathPlaceholder')" />
        <button class="btn" @click="pickDirectory">{{ t('wizard.chooseDir') }}</button>
      </div>
    </section>

    <section v-else-if="launchMode === 'custom'" class="card">
      <h2>{{ t('wizard.launchCommand') }}</h2>
      <input v-model="customCommand" class="input" placeholder="node apps/cli/lib/bin.js web" />
    </section>

    <section v-else class="card">
      <h2>{{ t('wizard.npmMode') }}</h2>
      <p class="muted">{{ t('wizard.npmModeDesc1') }}<code>npx @deepseek-ai/dsh web</code>{{ t('wizard.npmModeDesc2') }}</p>
    </section>

    <section class="card">
      <h2>{{ t('wizard.port') }}</h2>
      <div class="row">
        <input v-model.number="port" type="number" min="1" max="65535" class="input port" />
        <span class="muted">{{ t('wizard.portDesc', { port }) }}</span>
      </div>
      <p v-if="!portValid" class="error-text">{{ t('wizard.portInvalid') }}</p>
    </section>

    <details class="card install">
      <summary>{{ t('wizard.installHint') }}</summary>
      <ul>
        <li>
          <strong>{{ t('wizard.installA') }}</strong>{{ t('wizard.installA1') }}<code>npx @deepseek-ai/dsh web</code>{{ t('wizard.installA2') }}<code>npm i -g @deepseek-ai/dsh</code>{{ t('wizard.installA3') }}
        </li>
        <li>
          <strong>{{ t('wizard.installB') }}</strong><code>git clone https://github.com/deepseek-ai/deepseek-harness.git</code> → <code>pnpm install</code> → <code>pnpm run build</code>{{ t('wizard.installB1') }}
        </li>
        <li>
          <strong>{{ t('wizard.installDeps') }}</strong> {{ t('wizard.installDepsDesc') }}
        </li>
        <li>
          {{ t('wizard.installMore') }}
          <a href="https://github.com/deepseek-ai/deepseek-harness" target="_blank" rel="noreferrer">{{ t('wizard.installMoreLink') }}</a>
        </li>
      </ul>
    </details>

    <section class="card">
      <div class="row between">
        <h2>{{ t('wizard.envDetect') }}</h2>
        <button class="btn btn--ghost" :disabled="detecting" @click="runDetect">
          {{ detecting ? t('wizard.detecting') : t('wizard.detect') }}
        </button>
      </div>
      <ul v-if="envReport" class="checklist">
        <li :data-ok="envReport.node.ok"><span>Node.js</span><em>{{ envReport.node.detail }}</em></li>
        <li :data-ok="envReport.pnpm.ok"><span>pnpm</span><em>{{ envReport.pnpm.detail }}</em></li>
        <li :data-ok="envReport.npx.ok"><span>npx</span><em>{{ envReport.npx.detail }}</em></li>
        <li v-if="envReport.sourceDir" :data-ok="envReport.sourceDir.ok">
          <span>{{ t('wizard.sourceDir') }}</span><em>{{ envReport.sourceDir.detail }}</em>
        </li>
      </ul>
    </section>

    <p v-if="error" class="error-text">{{ error }}</p>

    <div class="row">
      <button class="btn btn--primary grow" :disabled="!canSubmit || saving" @click="submit">
        {{ saving ? t('wizard.saving') : t('wizard.save') }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.radio {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: 8px;
  cursor: pointer;
}
.radio + .radio {
  margin-top: 8px;
}
.radio small {
  display: block;
  color: var(--muted);
  margin-top: 2px;
}
.radio strong {
  display: block;
}
.install ul {
  padding-left: 18px;
  line-height: 1.7;
}
.checklist {
  list-style: none;
  padding: 0;
  margin: 12px 0 0;
}
.checklist li {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 6px 0;
  border-bottom: 1px solid var(--border);
}
.checklist li::before {
  content: '✗';
  color: var(--danger);
  margin-right: 8px;
}
.checklist li[data-ok='true']::before {
  content: '✓';
  color: var(--ok);
}
.checklist em {
  color: var(--muted);
  font-style: normal;
  text-align: right;
}
</style>
