<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { LauncherConfig } from '@shared/types/config.ts'
import type { ShortcutResult } from '@shared/types/ipc/index.ts'
import type { Locale } from '@shared/types/i18n.ts'
import { useI18n, setLocale, SUPPORTED_LOCALES } from '@renderer/i18n/index.ts'

const props = defineProps<{ config: LauncherConfig }>()

const { t } = useI18n()

const language = ref<Locale>(props.config.language)
const launchMode = ref<'source' | 'npm' | 'custom'>(props.config.launchMode)
const dshPath = ref(props.config.dshPath)
const customCommand = ref(props.config.command.join(' '))
const port = ref(props.config.port)
const autoStartOnLaunch = ref(props.config.autoStartOnLaunch)
const closeBehavior = ref<'tray' | 'exit'>(props.config.closeBehavior ?? 'tray')
const onClose = ref<'stop' | 'detach'>(props.config.onClose)

const saving = ref(false)
const message = ref('')
const error = ref('')
const shortcut = ref<ShortcutResult | null>(null)
const dirCheck = ref<{ ok: boolean; detail: string } | null>(null)

// Switch the whole UI immediately when the user picks a language.
watch(language, v => setLocale(v), { immediate: true })

watch(() => props.config, cfg => {
  language.value = cfg.language
  launchMode.value = cfg.launchMode
  dshPath.value = cfg.dshPath
  customCommand.value = cfg.command.join(' ')
  port.value = cfg.port
  autoStartOnLaunch.value = cfg.autoStartOnLaunch
  closeBehavior.value = cfg.closeBehavior ?? 'tray'
  onClose.value = cfg.onClose
})

const portValid = computed(() => Number.isInteger(port.value) && port.value >= 1 && port.value <= 65_535)

const pickDirectory = async (): Promise<void> => {
  const picked = await window.api.pickDirectory()
  if (picked) dshPath.value = picked
}

const checkDir = async (): Promise<void> => {
  const report = await window.api.detectEnv(launchMode.value === 'source' ? dshPath.value.trim() : '', language.value)
  if (report.sourceDir) dirCheck.value = { ok: report.sourceDir.ok, detail: report.sourceDir.detail }
}

const save = async (): Promise<void> => {
  error.value = ''
  message.value = ''
  if (!portValid.value) {
    error.value = t('wizard.portInvalid')
    return
  }
  saving.value = true
  try {
    const patch: Partial<LauncherConfig> = {
      launchMode: launchMode.value,
      port: port.value,
      autoStartOnLaunch: autoStartOnLaunch.value,
      closeBehavior: closeBehavior.value,
      onClose: onClose.value,
      language: language.value,
    }
    if (launchMode.value === 'source') {
      patch.dshPath = dshPath.value.trim()
    } else if (launchMode.value === 'custom') {
      patch.command = customCommand.value.trim().split(/\s+/).filter(Boolean)
    }
    await window.api.saveConfig(patch)
    message.value = t('settings.saved')
  } catch (err) {
    error.value = t('common.saveFailed', { msg: (err as Error).message })
  } finally {
    saving.value = false
  }
}

const makeShortcut = async (): Promise<void> => {
  shortcut.value = await window.api.createShortcut()
}

const reset = async (): Promise<void> => {
  if (!window.confirm(t('settings.resetConfirm'))) return
  message.value = ''
  error.value = ''
  await window.api.resetConfig()
}
</script>

<template>
  <div class="view settings">
    <h1>{{ t('settings.title') }}</h1>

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
        <span><strong>{{ t('wizard.modeSource') }}</strong><small>{{ t('settings.modeSourceDesc') }}</small></span>
      </label>
      <label class="radio">
        <input v-model="launchMode" type="radio" value="npm" />
        <span><strong>{{ t('wizard.modeNpm') }}</strong><small>{{ t('settings.modeNpmDesc') }}</small></span>
      </label>
      <label class="radio">
        <input v-model="launchMode" type="radio" value="custom" />
        <span><strong>{{ t('wizard.modeCustom') }}</strong><small>{{ t('settings.modeCustomDesc') }}</small></span>
      </label>
    </section>

    <section v-if="launchMode === 'source'" class="card">
      <h2>{{ t('wizard.dshPath') }}</h2>
      <div class="row">
        <input v-model="dshPath" class="input grow" />
        <button class="btn" @click="pickDirectory">{{ t('wizard.chooseDir') }}</button>
        <button class="btn btn--ghost" @click="checkDir">{{ t('settings.check') }}</button>
      </div>
      <p v-if="dirCheck" :class="dirCheck.ok ? 'ok-text' : 'error-text'">{{ dirCheck.detail }}</p>
    </section>

    <section v-else-if="launchMode === 'custom'" class="card">
      <h2>{{ t('wizard.launchCommand') }}</h2>
      <input v-model="customCommand" class="input" />
    </section>

    <section class="card">
      <h2>{{ t('settings.network') }}</h2>
      <label class="field">
        <span>{{ t('settings.port') }}</span>
        <input v-model.number="port" type="number" min="1" max="65535" class="input port" />
      </label>
      <p v-if="!portValid" class="error-text">{{ t('wizard.portInvalid') }}</p>
    </section>

    <section class="card">
      <h2>{{ t('settings.behavior') }}</h2>
      <label class="check">
        <input v-model="autoStartOnLaunch" type="checkbox" />
        <span>{{ t('settings.autoStart') }}</span>
      </label>
      <label class="field">
        <span>{{ t('settings.closeBehavior') }}</span>
        <select v-model="closeBehavior" class="input">
          <option value="tray">{{ t('settings.tray') }}</option>
          <option value="exit">{{ t('settings.exit') }}</option>
        </select>
      </label>
      <label class="field">
        <span>{{ t('settings.onClose') }}</span>
        <select v-model="onClose" class="input">
          <option value="stop">{{ t('settings.onCloseStop') }}</option>
          <option value="detach">{{ t('settings.onCloseDetach') }}</option>
        </select>
      </label>
    </section>

    <section class="card">
      <h2>{{ t('settings.shortcutAndReset') }}</h2>
      <div class="row">
        <button class="btn" @click="makeShortcut">{{ t('settings.createShortcut') }}</button>
        <button class="btn btn--danger-ghost" @click="reset">{{ t('settings.reset') }}</button>
      </div>
      <p v-if="shortcut" :class="shortcut.ok ? 'ok-text' : 'error-text'">
        {{ shortcut.detail }} <code v-if="shortcut.ok">{{ shortcut.path }}</code>
      </p>
    </section>

    <p v-if="message" class="ok-text">{{ message }}</p>
    <p v-if="error" class="error-text">{{ error }}</p>

    <div class="row">
      <button class="btn btn--primary grow" :disabled="saving" @click="save">
        {{ saving ? t('wizard.saving') : t('settings.save') }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.field {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 12px;
}
.field > span {
  min-width: 120px;
  color: var(--muted);
}
.check {
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
}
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
</style>
