<script setup lang="ts">
import { computed, ref, shallowRef, reactive, provide, onMounted, onBeforeUnmount } from 'vue'
import {
  AudioLines,
  Clapperboard,
  Film,
  FileScan,
  Play,
  Trash2,
  ShieldCheck,
  TriangleAlert,
  X,
  LoaderCircle,
  FileText,
  Check,
} from '@lucide/vue'
import { PDFDocument } from 'pdf-lib'
import { isStudioVideo, accepts, type StudioTool, type ToolKey } from '../../core/catalog'
import { formatSize } from '../../core/files'
import { deviceLimits, exampleVideo } from '../../core/video/engine'
import { studioExample, runMedia } from '../../core/studio/engine'
import { options, type Progress } from '../../core/studio/model'
import { busy, notify, t, tr, recordTask } from '../../state'
import { park, type StudioDraft } from '../../drafts'
import { blank, tracks, studioKey, describeError, stageName } from './context'
import ToolHeader from '../ToolHeader.vue'
import FilePicker from '../FilePicker.vue'
import Modal from '../Modal.vue'
import Render from './Render.vue'
import Voice from './Voice.vue'
import Transcribe from './Transcribe.vue'
import DocumentEditor from './DocumentEditor.vue'
import PackPanel from './PackPanel.vue'
import poster from '../../assets/video-poster.svg?inline'
const props = defineProps<{ tool: StudioTool; files: File[]; draft?: StudioDraft }>()
const emit = defineEmits<{
  open: [id: ToolKey, files?: File[]]
  pending: [File[]]
  accepted: []
  back: []
}>()
const d = reactive(props.draft?.data ?? blank(props.tool))
const job = reactive({ stage: '', fraction: 0, error: '', details: '' })
const confirmation = shallowRef<File[]>()
const ready = ref(0)
const isVideo = isStudioVideo(props.tool)
const limits = deviceLimits()
const pack = computed(() => (d.tool === 'ocr' ? 'ocr' : d.tool === 'transcribe' ? 'asr' : undefined))
const example = computed(() =>
  d.tool === 'ocr'
    ? t('试用示例 PDF', 'Try sample PDF')
    : d.tool === 'transcribe'
      ? t('试用示例录音', 'Try sample audio')
      : t('试用示例视频', 'Try sample video'),
)
const tabs = [
  ['video-compress', ['压缩', 'Compress']],
  ['gif', ['动图', 'GIF']],
  ['extract', ['提取音频', 'Audio']],
  ['video-convert', ['转格式', 'Convert']],
] as const
let controller: AbortController | undefined
let transferring = false
async function run(
  stage: string,
  work: (signal: AbortSignal, p: Progress) => Promise<void>,
  record = false,
) {
  if (busy.value) return
  busy.value = true
  Object.assign(job, { stage, fraction: 0, error: '', details: '' })
  const own = (controller = new AbortController())
  try {
    await work(own.signal, (name, fraction) => {
      if (!own.signal.aborted) {
        job.stage = name
        job.fraction = Math.max(0, Math.min(1, fraction || 0))
      }
    })
    own.signal.throwIfAborted()
    if (record) recordTask({ tool: d.tool, total: 1, count: 1, results: [], errors: 0 })
  } catch (e) {
    if (own.signal.aborted)
      notify(t('已取消，原文件和设置已保留', 'Canceled. Your file and settings are intact.'))
    else {
      job.error = e instanceof Error ? e.message : 'invalid'
      if (/encrypt|password/i.test(job.error)) job.error = 'encrypted'
      notify(describeError(job.error))
    }
  } finally {
    if (controller === own) {
      controller = undefined
      busy.value = false
      job.stage = ''
    }
  }
}
async function load(files: File[], sample = false) {
  confirmation.value = undefined
  if (!files.length && !sample) {
    Object.assign(d, blank(props.tool), { file: undefined, info: undefined })
    ready.value++
    job.error = ''
    return
  }
  await run('read', async (signal, p) => {
    const file = sample
      ? isVideo
        ? await exampleVideo(signal)
        : await studioExample(d.tool === 'ocr' ? 'scan' : 'speech', signal)
      : files[0]
    const next = blank(props.tool)
    if (!accepts(d.tool, file) || !file.size) throw Error('invalid')
    next.file = file
    if (d.tool === 'tts') {
      if (file.size > 512 * 1024) throw Error('text')
      try {
        next.text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
        if (next.text.includes('\0')) throw Error()
      } catch {
        throw Error('text')
      }
    } else if (d.tool === 'ocr') {
      if (file.size > Math.min(80 * 1024 * 1024, limits.bytes)) throw Error('tooLarge')
      const doc = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false })
      next.count = doc.getPageCount()
      if (!next.count) throw Error('invalid')
    } else {
      const info = await runMedia({ action: 'probe', file, limits }, signal, p)
      if (!info.videos && d.tool !== 'extract' && d.tool !== 'transcribe') throw Error('noVideo')
      next.info = info
      const pass = tracks.get(file)
      next.config = options(isStudioVideo(d.tool) ? d.tool : 'extract')
      next.config.format = info.container === 'MP4' ? 'webm' : 'mp4'
      next.config.track = pass?.track ?? (info.audio.length === 1 ? info.audio[0].number : 0)
      next.config.start = pass?.start ?? 0
      next.config.end = pass?.end ?? (d.tool === 'gif' ? Math.min(info.duration, 3) : info.duration)
      if (d.tool === 'video-compress' && file.size < 2000000) {
        next.config.target = Math.max(0.01, Math.floor((file.size * 0.7) / 10000) / 100)
      }
      tracks.delete(file)
    }
    signal.throwIfAborted()
    Object.assign(d, next)
    ready.value++
    if (files.length > 1) emit('pending', files.slice(1))
  })
}
function add(files: File[]) {
  if (busy.value) return
  if (d.file || d.text.trim()) confirmation.value = files
  else void load(files)
}
function open(id: ToolKey, files: File[] = []) {
  if (isVideo && isStudioVideo(id) && files[0] === d.file) transferring = true
  emit('open', id, files)
}
function selectTool(id: StudioTool) {
  if (d.tool !== id) open(id, d.file ? [d.file] : [])
}
provide(studioKey, { d, job, run, open, add })
defineExpose({ add })
onMounted(() => {
  const files = props.files
  emit('accepted')
  if (files.length) add(files)
})
onBeforeUnmount(() => {
  controller?.abort()
  if (!transferring && (d.file || d.text.trim())) park({ kind: 'studio', tool: d.tool, data: d })
})
</script>
<template>
  <section class="video-studio studio">
    <div class="v-header">
      <ToolHeader :tool="tool" @back="emit('back')" />
      <div
        v-if="isVideo"
        class="segment v-tabs s-tabs"
        :aria-label="t('视频处理', 'Video processing')"
        role="group"
      >
        <button
          v-for="[id, name] in tabs"
          :key="id"
          :disabled="busy"
          :aria-pressed="d.tool === id"
          @click="selectTool(id)"
        >
          {{ tr(name) }}
        </button>
      </div>
    </div>
    <div v-if="job.stage" class="job-banner card" role="status">
      <div class="row spread">
        <b><LoaderCircle class="spin" />{{ stageName(job.stage) }} {{ job.details }}</b>
        <button class="text-button" @click="controller?.abort()"><X />{{ t('取消', 'Cancel') }}</button>
      </div>
      <div class="row">
        <progress v-if="job.fraction" :value="job.fraction" max="1" /><progress v-else />
        <span v-if="job.fraction">{{ Math.round(job.fraction * 100) }}%</span>
      </div>
    </div>
    <div v-if="job.error" class="s-alert row" role="alert">
      <TriangleAlert /><span>{{ describeError(job.error) }}</span
      ><button class="icon-button" :aria-label="t('关闭', 'Close')" @click="job.error = ''">
        <X />
      </button>
    </div>
    <template v-if="!d.file && d.tool !== 'tts'">
      <div class="video-empty">
        <div class="blank-drop card">
          <span class="drop-symbol"
            ><component :is="d.tool === 'ocr' ? FileScan : d.tool === 'transcribe' ? AudioLines : Film"
          /></span>
          <h2>
            {{
              d.tool === 'ocr'
                ? t('拖入扫描件或文字 PDF', 'Drop a scanned or digital PDF')
                : d.tool === 'transcribe'
                  ? t('拖入录音或视频', 'Drop audio or video here')
                  : d.tool === 'extract'
                    ? t('拖入含音轨的视频或音频', 'Drop a video or audio file')
                    : t('拖入视频，开始处理', 'Drop a video here')
            }}
          </h2>
          <p class="muted">
            {{
              d.tool === 'ocr'
                ? t(
                    '中英文识别 · 原页对照 · 可编辑 Word',
                    'Chinese & English · Side-by-side review · Editable Word',
                  )
                : d.tool === 'transcribe' || d.tool === 'extract'
                  ? 'MP3 · WAV · M4A · FLAC · MP4 · MOV · WebM'
                  : 'MP4 · MOV · WebM'
            }}
          </p>
          <FilePicker v-if="!busy" :tool="d.tool" @selected="add" />
          <p class="hint">
            <ShieldCheck />{{ t('本地处理', 'On device') }} · {{ t('最大', 'Up to') }}
            {{ d.tool === 'ocr' ? Math.min(80, limits.bytes / 1048576) : limits.bytes / 1048576 }} MiB
          </p>
        </div>
        <article class="card v-example">
          <button
            v-if="isVideo"
            class="v-poster"
            :aria-label="example"
            :disabled="busy"
            @click="load([], true)"
          >
            <img :src="poster" alt="" /><span><Play fill="currentColor" /></span><small>00:06</small>
          </button>
          <button
            v-else
            class="s-art"
            :class="{ paper: d.tool === 'ocr' }"
            :aria-label="example"
            :disabled="busy"
            @click="load([], true)"
          >
            <template v-if="d.tool === 'ocr'"
              ><span class="sheet original">PDF<i /><i /><i /><i /></span
              ><span class="sheet word">W<i /><i /><i /><i /></span><span class="scan-line"
            /></template>
            <template v-else
              ><span class="sound-bars"
                ><i
                  v-for="n in 46"
                  :key="n"
                  :style="{
                    height: 10 + Math.abs(Math.sin(n * 0.4) * Math.cos(n * 0.95)) * 80 + '%',
                  }" /></span
              ><span class="art-play"><Play fill="currentColor" /></span
            ></template>
          </button>
          <div class="v-example-copy">
            <h2>{{ t('先用示例试一试', 'Try an example') }}</h2>
            <p class="muted">
              {{
                isVideo
                  ? t('湖畔热气球 · 6 秒 · 含环境声', 'Alpine lake · 6 seconds · Ambient sound')
                  : d.tool === 'ocr'
                    ? t('两页 PDF · 英文文字与中文扫描页', 'Two pages · English text & Chinese scan')
                    : t('中文会议通知 · 11 秒 · 两段语音', 'Mandarin notice · 11 seconds · Two phrases')
              }}
            </p>
            <button class="secondary" :disabled="busy" @click="load([], true)">
              <component :is="isVideo ? Clapperboard : d.tool === 'ocr' ? FileText : AudioLines" />{{
                example
              }}
            </button>
          </div>
        </article>
      </div>
      <PackPanel v-if="pack" :id="pack" class="s-after" />
      <div v-else class="s-note">
        <Check />{{
          d.tool === 'video-compress'
            ? t(
                '按成品的实际字节数判定是否达标。你可以自己选择分辨率和是否保留原声。',
                'Checks the real byte count. You control resolution and audio.',
              )
            : d.tool === 'gif'
              ? t(
                  '选择最长 10 秒的片段，调整宽度、帧率、颜色与循环次数。',
                  'Choose up to 10 seconds. Set width, frame rate, palette and looping.',
                )
              : d.tool === 'extract'
                ? t(
                    '多音轨可单独试听、保存，也可以把原始音轨直接送去转写。',
                    'Preview and export a single track or send it to transcription.',
                  )
                : t(
                    '支持 H.264 / AAC 与 VP9 / Opus。兼容的原始轨道优先直接复制。',
                    'H.264 / AAC and VP9 / Opus. Compatible original tracks are copied when possible.',
                  )
        }}
      </div>
    </template>
    <template v-else>
      <div class="row s-source" v-if="d.file">
        <b class="cut" :title="d.file.name">{{ d.file.name }}</b><small>{{
          formatSize(d.file.size)
        }}</small>
        <button class="text-button" :disabled="busy" @click="add([])">
          <Trash2 />{{ t('清空', 'Clear') }}
        </button>
      </div>
      <Voice v-if="d.tool === 'tts'" :key="ready" />
      <DocumentEditor v-else-if="d.tool === 'ocr'" :key="ready" />
      <Transcribe v-else-if="d.tool === 'transcribe'" :key="ready" />
      <Render v-else :key="ready" />
    </template>
    <Modal
      v-if="confirmation"
      :title="
        confirmation.length
          ? t('替换当前文件？', 'Replace this file?')
          : t('清空当前任务？', 'Clear this task?')
      "
      @close="confirmation = undefined"
    >
      <p class="muted">
        {{
          t(
            '当前页面的改动和未下载的结果将被移除。原文件保持不变。',
            'Edits and unsaved output on this page will be removed. Your original file stays intact.',
          )
        }}
      </p>
      <div class="row s-confirm">
        <button class="secondary" @click="confirmation = undefined">{{ t('取消', 'Cancel') }}</button>
        <button class="danger" @click="load(confirmation)">
          {{ confirmation.length ? t('确认替换', 'Replace') : t('确认清空', 'Clear') }}
        </button>
      </div>
    </Modal>
  </section>
</template>
