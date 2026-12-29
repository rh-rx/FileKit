<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Download, FolderOpen, PackageCheck, Trash2, HardDrive, CheckCircle2, X } from '@lucide/vue'
import { busy, t, tr } from '../../state'
import { download } from '../../core/files'
import {
  manifests,
  packState,
  refresh,
  install,
  embedded,
  removePack,
  readPack,
  cancelPack,
  portable,
  type PackId,
} from '../../core/packs'
const props = defineProps<{ id: PackId; manage?: boolean }>()
const meta = manifests[props.id],
  state = packState[props.id]
const folder = ref<HTMLInputElement>(),
  picker = ref<HTMLInputElement>(),
  confirm = ref(false),
  saving = ref(false)
const label = computed(() =>
  tr(
    (
      {
        asr: ['语音识别包', 'Transcription'],
        tts: ['中英朗读包', 'Narration'],
        ocr: ['文档识别包', 'Document OCR'],
      } as const
    )[props.id],
  ),
)
const mb = (bytes: number) => (bytes / 1e6).toFixed(1) + ' MB'
const model = {
  asr: 'SenseVoiceSmall · Silero VAD',
  tts: 'Matcha · Vocos',
  ocr: 'PDF.js · Tesseract · DOCX',
}[props.id]
onMounted(() => refresh(props.id))
function imported(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (file) void install(props.id, file)
  input.value = ''
}
function directory(event: Event) {
  const input = event.target as HTMLInputElement
  const lookup = new Map(Array.from(input.files ?? []).map((file) => [file.name, file]))
  const parts = meta.chunks.map((part) => lookup.get(part.sha + '.bin'))
  if (parts.some((part) => !part)) state.error = 'integrity'
  else void install(props.id, new File(parts as File[], 'FileKit.fkpack'))
  input.value = ''
}
async function save() {
  saving.value = true
  try {
    const { archive } = await readPack(props.id, new AbortController().signal)
    download({ blob: archive, name: 'FileKit-' + props.id.toUpperCase() + '.fkpack' })
  } catch {
    state.error = 'integrity'
  } finally {
    saving.value = false
  }
}
async function remove() {
  try {
    await removePack(props.id)
  } catch {
    state.error = 'storage'
  }
  confirm.value = false
}
</script>
<template>
  <div class="pack-panel" :class="{ installed: state.ready, manage }" :data-pack="id">
    <div class="row pack-top">
      <component :is="state.ready ? PackageCheck : HardDrive" />
      <div>
        <b>{{ label }}</b> · {{ mb(meta.size) }}
        <p class="hint">{{ model }}</p>
      </div>
      <span v-if="state.ready" class="pack-ok"
        ><CheckCircle2 />{{
          embedded(id)
            ? t('内置', 'Built in')
            : state.temporary
              ? t('本次可用', 'This tab')
              : t('已安装', 'Installed')
        }}</span
      >
    </div>
    <template v-if="state.installing">
      <progress max="1" :value="state.progress" />
      <div class="row spread">
        <small>{{ t('分片校验', 'Verifying') }} · {{ Math.round(state.progress * 100) }}%</small>
        <button class="link" @click="cancelPack(id)"><X />{{ t('取消', 'Cancel') }}</button>
      </div>
    </template>
    <template v-else>
      <p class="hint" v-if="!state.ready">
        {{
          portable
            ? t('导入对应的 .fkpack 文件即可离线使用。', 'Import the matching .fkpack to work offline.')
            : t(
                '首次安装仅下载组件，文件和文字留在本机。',
                'Only downloads the pack. Your content stays local.',
              )
        }}
      </p>
      <p class="hint" v-if="state.temporary">
        {{
          t(
            '存储空间不足或未授权，关闭页面后需要重新导入。',
            'Local storage unavailable. Reimport after closing this tab.',
          )
        }}
      </p>
      <p class="error" role="alert" v-if="state.error">
        {{
          state.error === 'canceled'
            ? t('已暂停，已校验的分片可以复用。', 'Paused. Verified parts are retained.')
            : state.error === 'integrity'
              ? t(
                  '校验失败，请选择本版本对应的完整资源包。',
                  'Integrity check failed. Select the matching full pack.',
                )
              : state.error === 'secure'
                ? t(
                    '请通过 HTTPS、localhost 或独立版打开。',
                    'Open over HTTPS, localhost or the standalone HTML.',
                  )
                : state.error === 'storage'
                  ? t('浏览器未允许删除，请检查存储权限。', 'Check browser storage permission.')
                  : t(
                      '下载中断，可继续安装或导入本地资源包。',
                      'Download interrupted. Resume or import a local pack.',
                    )
        }}
      </p>
      <div class="row wrap pack-actions" v-if="(!state.ready || manage) && !embedded(id)">
        <template v-if="confirm">
          <button class="danger" @click="remove">{{ t('确认删除', 'Confirm removal') }}</button>
          <button class="text-button" @click="confirm = false">{{ t('取消', 'Cancel') }}</button>
        </template>
        <template v-else>
          <button
            class="primary"
            v-if="!portable && !state.ready"
            :disabled="busy"
            @click="install(id)"
          >
            <Download />{{ state.bytes ? t('继续安装', 'Resume') : t('安装资源包', 'Install pack') }}
          </button>
          <button
            v-if="!state.ready"
            :class="portable ? 'primary' : 'secondary'"
            :disabled="busy"
            @click="picker?.click()"
          >
            <FolderOpen />{{ t('本地导入', 'Import') }}
          </button>
          <input
            type="file"
            hidden
            ref="picker"
            :data-testid="'import-' + id"
            accept=".fkpack"
            @change="imported"
          />
          <template v-if="portable && !state.ready">
            <button class="link" :disabled="busy" @click="folder?.click()">
              {{ t('选择项目中的 packs 文件夹', 'Select the project packs folder') }}
            </button>
            <input
              type="file"
              hidden
              ref="folder"
              webkitdirectory
              multiple
              :data-testid="'folder-' + id"
              @change="directory"
            />
          </template>
          <button v-if="state.ready" class="secondary" :disabled="saving || busy" @click="save">
            <Download />{{ t('导出资源包', 'Export pack') }}
          </button>
          <button
            v-if="manage && state.bytes"
            class="text-button error"
            :disabled="busy || saving"
            @click="confirm = true"
          >
            <Trash2 />{{ t('删除', 'Remove') }}
          </button>
        </template>
      </div></template
    >
  </div>
</template>
