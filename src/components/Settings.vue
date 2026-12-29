<script setup lang="ts">
import { ShieldCheck, HardDrive, CloudOff, LockKeyhole, Check } from '@lucide/vue'
import { dark, locale, t, offline } from '../state'
import { videoEnabled } from '../core/catalog'
import PackPanel from './studio/PackPanel.vue'
import { download } from '../core/files'
defineProps<{ privacy: boolean }>()
function notices() {
  const name = 'THIRD_PARTY_NOTICES.txt'
  const embedded =
    document.querySelector<HTMLTemplateElement>('#third-party-notices')?.content.textContent
  if (embedded) download({ blob: new Blob([embedded], { type: 'text/plain;charset=utf-8' }), name })
  else {
    const link = document.createElement('a')
    link.href = './' + name
    link.download = name
    link.click()
  }
}
</script>
<template>
  <div v-if="!privacy" class="preferences stack">
    <div class="row spread">
      <b>{{ t('界面语言', 'Language') }}</b>
      <div class="segment">
        <button :aria-pressed="locale === 'zh'" @click="locale = 'zh'">简体中文</button>
        <button :aria-pressed="locale === 'en'" @click="locale = 'en'">English</button>
      </div>
    </div>
    <div class="row spread">
      <b>{{ t('外观', 'Appearance') }}</b>
      <div class="segment">
        <button :aria-pressed="!dark" @click="dark = false">{{ t('浅色', 'Light') }}</button>
        <button :aria-pressed="dark" @click="dark = true">{{ t('深色', 'Dark') }}</button>
      </div>
    </div>
  </div>
  <section v-if="!privacy && videoEnabled" class="manage-packs stack">
    <h3>{{ t('离线资源包', 'Offline packs') }}</h3>
    <PackPanel id="asr" manage /><PackPanel id="tts" manage /><PackPanel id="ocr" manage />
    <details class="hint">
      <summary>{{ t('资源来源与许可', 'Pack credits and licenses') }}</summary>
      <p>SenseVoiceSmall · FunAudioLLM / FunASR, Alibaba Group · FunASR Model License 1.1</p>
      <p>Silero VAD · MIT · sherpa-onnx 2.0.4 · Apache-2.0</p>
      <p>
        Matcha / Vocos · dengcunqin · Apache-2.0 ·
        {{ t('FileKit 精简权重版', 'FileKit compact weights') }}
      </p>
      <p>PDF.js / Tesseract · Apache-2.0 · docx · MIT</p>
      <button class="link" @click="notices">{{ t('下载完整许可声明', 'Download all notices') }}</button>
    </details>
  </section>
  <div class="privacy-list stack">
    <div>
      <ShieldCheck />
      <section>
        <b>{{ t('文件留在你的设备上', 'Files stay on your device') }}</b>
        <p>
          {{
            t(
              '文件在当前浏览器中处理，不上传服务器，也不接入第三方统计。',
              'FileKit runs locally in your browser. No file uploads or third-party analytics.',
            )
          }}
        </p>
      </section>
    </div>
    <div>
      <LockKeyhole />
      <section>
        <b>{{ t('保留原始文件', 'Originals stay intact') }}</b>
        <p>
          {{
            t(
              '处理结果单独下载，不会改写或删除原文件。请在关闭页面前保存结果。',
              'Download results as new files. Save them before leaving the page.',
            )
          }}
        </p>
      </section>
    </div>
    <div>
      <HardDrive />
      <section>
        <b>{{ t('本地存储范围', 'Local preferences') }}</b>
        <p>
          {{
            t(
              '浏览器会保存偏好设置、工作流、报名照规格和主动安装的资源包。文件、校对稿、任务记录与输出仅在本次会话中保留。',
              'Only settings, favorites, workflows, photo presets and optional packs are stored. Files, edits, history and outputs stay in this tab until reload or close.',
            )
          }}
        </p>
      </section>
    </div>
    <div>
      <component :is="offline ? Check : CloudOff" />
      <section>
        <b>{{
          offline ? t('基础离线资源已就绪', 'Base tools ready offline') : t('离线使用', 'Offline use')
        }}</b>
        <p>
          {{
            t(
              '请先通过 HTTPS 或 localhost 打开一次，或使用独立 HTML。语音和文档工具的离线包可在设置中管理。',
              'Use standalone HTML or first load the web app over HTTPS or localhost. Manage voice and document packs in Settings.',
            )
          }}
        </p>
      </section>
    </div>
  </div>
</template>
