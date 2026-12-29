<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import {
  AlertCircle,
  AudioLines,
  CheckCircle2,
  Clapperboard,
  Download,
  Film,
  ImageDown,
  Info,
  LoaderCircle,
  Maximize,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Scissors,
  ShieldCheck,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from '@lucide/vue'
import { getTool, videoTools } from '../core/catalog'
import { classifyAll } from '../core/recommend'
import { fileStem, formatSize, safeName } from '../core/files'
import { deviceLimits, exampleVideo, runVideo } from '../core/video/engine'
import {
  captureFrame,
  checkSignal,
  loadPicture,
  releaseMedia,
  sampleOutput,
  seekPicture,
} from '../core/video/media'
import {
  clockTime,
  codecLabel,
  issueOf,
  roundTime,
  safeRange,
  sameRange,
  validRange,
  VideoError,
  type CoverFormat,
  type MovieResult,
  type Progress,
  type Stage,
  type VideoInfo,
  type VideoIssue,
  type VideoTool,
} from '../core/video/model'
import { busy, notify, recordTask, t, tr } from '../state'
import { park, type VideoDraft } from '../drafts'
import { videoText, progressText } from '../videoText'
import { useVideoPlayer } from '../useVideoPlayer'
import FilePicker from './FilePicker.vue'
import ToolHeader from './ToolHeader.vue'
import VideoTimeline from './VideoTimeline.vue'
import poster from '../assets/video-poster.svg?inline'

const props = defineProps<{ tool: VideoTool; files: File[]; draft?: VideoDraft }>()
const emit = defineEmits<{
  back: []
  accepted: []
  pending: [files: File[]]
  open: [tool: import('../core/catalog').StudioTool | VideoTool | 'compress' | 'resize', files?: File[]]
}>()
const icons = { cover: Clapperboard, mute: VolumeX, trim: Scissors }
const shortNames = {
  cover: ['截封面', 'Capture'],
  mute: ['去声音', 'Mute'],
  trim: ['快速截取', 'Trim'],
} as const
const limits = deviceLimits()
const maxSize = limits.bytes / 1024 ** 2 + ' MiB'
const file = shallowRef<File>()
const info = shallowRef<VideoInfo>()
const url = ref('')
const ready = ref(false)
const fault = ref<VideoIssue>()
const progress = ref<{ stage: Stage; value: number }>()
const format = ref<CoverFormat>('jpeg')
const start = ref(0),
  end = ref(0),
  mute = ref(false),
  confirmed = ref(false)
const isTrim = computed(() => props.tool === 'trim')
const isCover = computed(() => props.tool === 'cover')
const silence = computed(() => props.tool === 'mute' || (isTrim.value && mute.value))
const {
  player,
  at,
  duration,
  playing,
  muted,
  soundOff,
  timeLabel,
  limit,
  play,
  pause,
  seek,
  update,
  onPause,
  onPlaying,
  fullscreen,
} = useVideoPlayer(info, silence)
const request = computed(() => ({ start: start.value, end: end.value }))
const actual = computed(() => (info.value ? safeRange(request.value, info.value.boundaries) : null))
const adjusted = computed(() => !!actual.value && !sameRange(request.value, actual.value))
const lost = computed(() =>
  actual.value ? actual.value.start - start.value + end.value - actual.value.end : 0,
)
const boundsText = computed(() => {
  const points = info.value?.boundaries ?? []
  const index = points.findIndex((t) => t >= start.value)
  const first = Math.max(0, Math.min(points.length - 7, (index < 0 ? 0 : index) - 2))
  const span = points.slice(first, first + 7)
  return (
    (first ? '…  ' : '') +
    span.map(roundTime).join(' · ') +
    (first + span.length < points.length ? '  …' : '')
  )
})
const audioText = computed(() => {
  if (!info.value?.audio.length) return t('无音轨', 'No audio')
  const labels = [
    ...new Set(info.value.audio.map((v) => (v ? codecLabel(v) : t('未验证', 'Unverified')))),
  ]
  return labels.join(' / ') + ' × ' + info.value.audio.length
})
const audioBlocked = computed(
  () => isTrim.value && !mute.value && info.value?.audio.some((c) => c !== 'aac'),
)
const block = computed<VideoIssue | undefined>(() => {
  if (!info.value || !ready.value || isCover.value) return
  if (props.tool === 'mute' && !info.value.audio.length) return 'noAudio'
  if (info.value.copyIssue) return info.value.copyIssue
  if (audioBlocked.value) return 'unsupportedAudio'
  if (isTrim.value && !validRange(request.value, duration.value)) return 'selection'
  if (isTrim.value && !actual.value) return 'unsafe'
})
const canRun = computed(
  () =>
    !!info.value &&
    ready.value &&
    !busy.value &&
    !block.value &&
    (!isTrim.value || !adjusted.value || confirmed.value),
)
const runText = computed(() =>
  isCover.value
    ? t('截取封面', 'Capture frame')
    : isTrim.value
      ? t('导出片段', 'Export clip')
      : t('移除全部音频', 'Remove all audio'),
)
const sourceIssue = ref<VideoIssue>()
type Result = {
  file: File
  url: string
  width: number
  height: number
  at?: number
  movie?: MovieResult
}
const result = shallowRef<Result>()
const outputPreview = ref<HTMLVideoElement>()
const resultPanel = ref<HTMLElement>()
const operation = ref<'read' | 'export'>()
let current: AbortController | undefined
function begin(kind: 'read' | 'export') {
  current = new AbortController()
  operation.value = kind
  busy.value = true
  fault.value = undefined
  progress.value = { stage: 'read', value: 0 }
  return current.signal
}
function finish(signal: AbortSignal) {
  if (current?.signal !== signal) return
  current = undefined
  busy.value = false
  operation.value = undefined
  progress.value = undefined
}
const report: Progress = (stage, fraction) => {
  const base = { read: 0, copy: 15, check: 65, sample: 90 },
    width = { read: 15, copy: 50, check: 25, sample: 10 }
  const value = operation.value === 'read' ? fraction * 95 : base[stage] + width[stage] * fraction
  progress.value = { stage, value: Math.min(100, Math.round(value)) }
}
function discard() {
  releaseMedia(outputPreview.value)
  if (result.value) URL.revokeObjectURL(result.value.url)
  result.value = undefined
}
function resetMedia() {
  pause()
  discard()
  ready.value = false
  releaseMedia(player.value)
  if (url.value) URL.revokeObjectURL(url.value)
  url.value = ''
}
function cancel() {
  current?.abort()
  if (operation.value === 'read') {
    resetMedia()
    sourceIssue.value = 'canceled'
  }
  if (current) finish(current.signal)
  notify(videoText('canceled'))
}
function clear() {
  if (busy.value) return
  resetMedia()
  file.value = undefined
  info.value = undefined
  sourceIssue.value = undefined
  fault.value = undefined
  at.value = start.value = end.value = 0
  format.value = 'jpeg'
  mute.value = soundOff.value = confirmed.value = false
}
function onMediaError() {
  if (!ready.value || !url.value) return
  if (current) cancel()
  resetMedia()
  sourceIssue.value = 'decode'
}
async function openSource(input: File, signal: AbortSignal, resume?: VideoDraft) {
  file.value = input
  info.value = undefined
  sourceIssue.value = undefined
  fault.value = undefined
  confirmed.value = false
  const facts = await runVideo({ action: 'inspect', file: input, limits }, signal, report)
  checkSignal(signal)
  info.value = facts
  start.value = resume?.start ?? 0
  end.value = resume?.end ?? facts.duration
  at.value = resume?.at ?? 0
  format.value = resume?.format ?? 'jpeg'
  mute.value = resume?.mute ?? false
  if (facts.copyIssue === 'pixels') throw new VideoError('pixels')
  const mime =
    facts.container === 'MOV'
      ? 'video/quicktime'
      : facts.container === 'MP4'
        ? 'video/mp4'
        : 'video/webm'
  url.value = URL.createObjectURL(input.type === mime ? input : input.slice(0, input.size, mime))
  await nextTick()
  checkSignal(signal)
  if (!player.value) throw new VideoError('decode')
  await loadPicture(player.value, url.value, signal)
  if (player.value.videoWidth !== facts.width || player.value.videoHeight !== facts.height)
    throw new VideoError('decode')
  if (!facts.copyIssue && Math.abs(player.value.duration - facts.duration) > 0.08)
    info.value = { ...facts, copyIssue: 'timeline' }
  if (at.value > 0) await seekPicture(player.value, at.value, signal)
  checkSignal(signal)
  ready.value = true
}
async function add(files: File[], resume?: VideoDraft, example = false) {
  if (busy.value || files.length > 500) {
    if (files.length > 500) notify(t('每次最多导入 500 个文件', 'Choose up to 500 files.'))
    return
  }
  if (file.value && !resume && !example) {
    if (files.length) emit('pending', files)
    notify(
      t(
        '文件已加入待处理，当前视频保持不变。',
        'Added to pending files. The current video is unchanged.',
      ),
    )
    return
  }
  resetMedia()
  sourceIssue.value = undefined
  const signal = begin('read')
  let classifying = files.length > 1
  try {
    let first = files[0]
    if (example) first = await exampleVideo(signal)
    else if (files.length > 1) {
      const selected = await classifyAll(files, signal)
      checkSignal(signal)
      classifying = false
      const found = selected.find((s) => s.kind === 'video')
      const pending = selected.filter((s) => s !== found).map((s) => s.raw)
      if (pending.length) emit('pending', pending)
      if (!found) throw new VideoError('format')
      first = found.file
    }
    checkSignal(signal)
    if (first) await openSource(first, signal, resume)
  } catch (e) {
    if (!signal.aborted) {
      sourceIssue.value = issueOf(e, example ? 'sample' : 'invalid')
      resetMedia()
    }
    if (classifying) emit('pending', files)
  } finally {
    finish(signal)
  }
}
function snapshot(): VideoDraft | undefined {
  if (!file.value) return
  return {
    kind: 'video',
    tool: props.tool,
    file: file.value,
    at: at.value,
    start: start.value,
    end: end.value,
    mute: mute.value,
    format: format.value,
  }
}
function retry() {
  if (!file.value) return
  const draft = info.value ? snapshot() : undefined
  const source = file.value
  file.value = undefined
  void add([source], draft)
}
defineExpose({ add })
onMounted(() => {
  const resume = props.draft
  const files = resume ? [resume.file] : props.files
  emit('accepted')
  if (files.length) void add(files, resume)
})
onBeforeUnmount(() => {
  const draft = snapshot()
  if (draft && info.value) park(draft)
  if (current) {
    current.abort()
    finish(current.signal)
  }
  resetMedia()
})
watch([start, end, () => props.tool], () => {
  confirmed.value = false
})
watch([start, end, mute, format, () => props.tool], () => {
  fault.value = undefined
  discard()
  if (limit.value !== undefined) pause()
})
watch(
  () => props.tool,
  () => {
    pause()
    soundOff.value = false
  },
)
function mark(edge: 'start' | 'end', value: number, move = false) {
  if (busy.value) return
  if (edge === 'start') start.value = value
  else end.value = value
  if (move) seek(value)
}
function whole() {
  start.value = 0
  end.value = duration.value
  seek(0)
}
function entered(event: Event) {
  return (event.target as HTMLInputElement).valueAsNumber
}
function selectTime(event: Event) {
  seek(entered(event))
  ;(event.target as HTMLInputElement).value = String(roundTime(at.value))
}
function preview(range?: { start: number; end: number }) {
  outputPreview.value?.pause()
  void play(range)
}
function sendCover(tool: 'compress' | 'resize') {
  if (result.value && !result.value.movie) emit('open', tool, [result.value.file])
}
async function run() {
  const source = file.value,
    el = player.value,
    facts = info.value
  if (!canRun.value || !source || !el || !facts) return
  const tool = props.tool
  pause()
  discard()
  const signal = begin('export')
  try {
    const stem = fileStem(source.name).slice(0, 95)
    let data: Omit<Result, 'url'>
    if (tool === 'cover') {
      report('copy', 0.3)
      const time = at.value
      const { blob, width, height } = await captureFrame(el, time, format.value, signal)
      checkSignal(signal)
      const name = safeName(
        stem + '-frame-' + Math.round(time * 1000) + 'ms.' + (format.value === 'jpeg' ? 'jpg' : 'png'),
      )
      data = { file: new File([blob], name, { type: blob.type }), width, height, at: time }
      report('check', 1)
    } else {
      const range = tool === 'trim' ? actual.value : { start: 0, end: facts.duration }
      if (!range) throw new VideoError('unsafe')
      const plan = { tool, range, mute: silence.value }
      const movie = await runVideo({ action: 'export', file: source, plan, limits }, signal, report)
      checkSignal(signal)
      await sampleOutput(movie, signal, (f) => report('sample', f))
      checkSignal(signal)
      const suffix =
        tool === 'trim' ? '-clip-' + roundTime(range.start) + '-' + roundTime(range.end) : ''
      const name = safeName(stem + suffix + (plan.mute ? '-muted' : '') + '.mp4')
      data = {
        file: new File([movie.blob], name, { type: 'video/mp4' }),
        movie,
        width: movie.width,
        height: movie.height,
      }
    }
    result.value = { ...data, url: URL.createObjectURL(data.file) }
    recordTask({ tool, total: 1, count: 1, errors: 0, results: [] })
    await nextTick()
    resultPanel.value?.focus({ preventScroll: true })
    resultPanel.value?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  } catch (e) {
    if (!signal.aborted) {
      fault.value = issueOf(e, tool === 'cover' ? 'capture' : 'verification')
      recordTask({ tool, total: 1, count: 0, errors: 1, results: [] })
    }
  } finally {
    finish(signal)
  }
}
</script>
<template>
  <section class="video-studio">
    <div class="v-header">
      <ToolHeader :tool="tool" @back="emit('back')" />
      <div class="segment v-tabs" role="group" :aria-label="t('视频工具', 'Video tools')">
        <button
          v-for="id in videoTools"
          :key="id"
          :aria-pressed="tool === id"
          :disabled="busy"
          @click="emit('open', id)"
        >
          <component :is="icons[id]" />{{ tr(shortNames[id]) }}
        </button>
      </div>
    </div>

    <div v-if="!file && !busy" class="video-empty">
      <div class="blank-drop card">
        <span class="drop-symbol"><Film /></span>
        <h2>{{ t('拖入视频，开始处理', 'Drop a video here') }}</h2>
        <p class="muted">
          {{
            t(
              '支持 MP4、MOV 和 WebM，按实际编码确定可用工具',
              'MP4, MOV and WebM. Available tools depend on the codec.',
            )
          }}
        </p>
        <FilePicker :tool="tool" @selected="add($event)" />
        <p class="hint">
          {{
            t(
              '每次处理一个视频，其余文件会加入待处理。',
              'One video at a time. Other files will stay pending.',
            )
          }}
        </p>
        <p v-if="sourceIssue" class="error" role="alert">{{ videoText(sourceIssue) }}</p>
      </div>
      <article class="card v-example">
        <button
          class="v-poster"
          :aria-label="t('载入湖畔热气球样片', 'Load the alpine lake clip')"
          @click="add([], undefined, true)"
        >
          <img :src="poster" alt="" />
          <span><Play fill="currentColor" /></span><small>00:06</small>
        </button>
        <div class="v-example-copy">
          <h2>{{ t('先用示例试一试', 'Try a sample clip') }}</h2>
          <p class="muted">
            {{ t('湖畔热气球 · 6 秒 · 含环境声', 'Alpine lake · 6 seconds · Ambient audio') }}
          </p>
          <button class="secondary" @click="add([], undefined, true)">
            <Clapperboard />{{ t('试用示例视频', 'Try sample video') }}
          </button>
        </div>
      </article>
      <div class="v-intro">
        <section>
          <Info />
          <div>
            <b>{{ t('当前工具', 'Selected tool') }}</b>
            <p>
              {{
                isCover
                  ? t(
                      '浏览器能解码画面时，可导出原显示尺寸的封面。',
                      'Capture the displayed resolution if the browser can decode the video.',
                    )
                  : tool === 'mute'
                    ? t(
                        '从 H.264 的 MP4 或 MOV 中移除全部音轨，保留视频数据。',
                        'Remove all audio from H.264 MP4 or MOV while preserving the encoded picture.',
                      )
                    : t(
                        '支持 H.264 的 MP4 或 MOV。只保留选区内可独立解码的片段。',
                        'For H.264 MP4 or MOV, export complete segments inside your selection.',
                      )
              }}
            </p>
          </div>
        </section>
        <section>
          <ShieldCheck />
          <div>
            <b>{{ t('本地处理', 'On your device') }}</b>
            <p>
              {{
                t(
                  '原片不会上传或改写。本机去声、截取的文件上限为 ' + maxSize + '。',
                  'Originals stay local and unchanged. Mute and trim accept up to ' +
                    maxSize +
                    ' here.',
                )
              }}
            </p>
          </div>
        </section>
      </div>
    </div>
    <div v-else class="v-workspace">
      <div class="v-main stack">
        <article class="card v-preview">
          <div class="row v-file">
            <Film />
            <div>
              <strong class="cut" :title="file?.name">{{
                file?.name ?? t('正在读取视频…', 'Opening video…')
              }}</strong>
              <div v-if="file" class="hint">
                {{ info?.container ?? t('视频', 'Video') }} · {{ formatSize(file.size) }} ·
                {{ file.size.toLocaleString() }} B
              </div>
            </div>
            <button v-if="!busy" class="text-button" @click="clear">
              <Trash2 />{{ t('清空', 'Clear') }}
            </button>
          </div>
          <div class="v-stage" :class="{ portrait: info && info.height > info.width }" v-if="url">
            <video
              ref="player"
              :muted="muted"
              playsinline
              preload="auto"
              :aria-label="t('原片预览', 'Source video')"
              :class="{ waiting: !ready }"
              @timeupdate="update"
              @pause="onPause"
              @ended="onPause"
              @playing="onPlaying"
              @error="onMediaError"
              @click="!busy && ready && preview()"
              @dblclick="ready && fullscreen()"
            ></video>
            <span v-if="!ready" class="v-loading"
              ><LoaderCircle class="spin" />{{ t('正在解码画面', 'Decoding picture') }}</span
            >
            <span class="v-muted" v-else-if="silence"
              ><VolumeX />{{ t('静音预览', 'Muted preview') }}</span
            >
          </div>
          <div class="v-unavailable" v-else-if="sourceIssue" role="alert">
            <AlertCircle />
            <h3>
              {{
                sourceIssue === 'canceled'
                  ? t('已取消读取', 'Read canceled')
                  : t('暂时无法预览', 'Preview unavailable')
              }}
            </h3>
            <p>{{ videoText(sourceIssue) }}</p>
            <div class="row wrap" v-if="file">
              <button class="secondary" @click="retry">
                <RotateCcw />{{ t('重新读取', 'Try again') }}</button
              ><button class="primary" @click="clear">{{ t('重新选择', 'Choose another') }}</button>
            </div>
          </div>
          <div v-else class="v-unavailable">
            <LoaderCircle class="spin" />{{ t('正在读取原片…', 'Reading the original…') }}
          </div>
          <template v-if="info && ready">
            <div class="v-controls row">
              <button
                class="v-play"
                :disabled="busy"
                :aria-label="playing ? t('暂停', 'Pause') : t('播放', 'Play')"
                @click="preview()"
              >
                <Pause v-if="playing" fill="currentColor" /><Play v-else fill="currentColor" />
              </button>
              <span class="v-clock">{{ timeLabel }}</span>
              <div class="row">
                <button v-if="!isCover && !isTrim" class="hint" :disabled="busy" @click="seek(0)">
                  <RotateCcw />{{ t('回到开头', 'Rewind') }}
                </button>
                <button
                  v-if="info.audio.length && !silence"
                  class="icon-button"
                  :disabled="busy"
                  :aria-pressed="soundOff"
                  :aria-label="
                    soundOff ? t('打开预览声音', 'Unmute preview') : t('关闭预览声音', 'Mute preview')
                  "
                  @click="soundOff = !soundOff"
                >
                  <component :is="soundOff ? VolumeX : Volume2" />
                </button>
                <button
                  class="icon-button"
                  :aria-label="t('全屏预览', 'Fullscreen')"
                  :disabled="busy"
                  @click="fullscreen"
                >
                  <Maximize />
                </button>
              </div>
            </div>
            <VideoTimeline
              :key="url"
              :url="url"
              :duration="duration"
              :at="at"
              :start="start"
              :end="end"
              :trim="isTrim && !info.copyIssue"
              :actual="actual"
              :keys="info.boundaries"
              :disabled="busy"
              :thumbnails="
                !!file &&
                file.size <= Math.min(limits.bytes, 64 * 1024 ** 2) &&
                info.width * info.height <= 2560 * 1440
              "
              @seek="seek"
              @mark="(edge, v) => mark(edge, v, true)"
            />
            <div class="v-markers row spread" v-if="isTrim && !info.copyIssue">
              <button class="secondary" :disabled="busy" @click="mark('start', at)">
                {{ t('设为起点', 'Set start') }}
              </button>
              <button
                class="link"
                :disabled="busy || !actual || !!audioBlocked"
                @click="actual && preview(actual)"
              >
                <component :is="limit === undefined ? Play : Pause" />{{
                  limit === undefined ? t('预览实际区间', 'Preview clip') : t('暂停预览', 'Pause clip')
                }}
              </button>
              <button class="secondary" :disabled="busy" @click="mark('end', at)">
                {{ t('设为终点', 'Set end') }}
              </button>
            </div>
          </template>
        </article>
        <section class="card v-facts" v-if="info">
          <h3 class="row"><Info />{{ t('视频信息', 'Video details') }}</h3>
          <dl>
            <div>
              <dt>{{ t('显示尺寸', 'Display size') }}</dt>
              <dd>{{ info.width }} × {{ info.height }}</dd>
            </div>
            <div>
              <dt>{{ t('画面时长', 'Video duration') }}</dt>
              <dd>{{ clockTime(info.duration) }}</dd>
            </div>
            <div>
              <dt>{{ t('视频编码', 'Video codec') }}</dt>
              <dd>
                {{ info.codec ? codecLabel(info.codec) : t('未验证', 'Unverified')
                }}{{ info.hdr ? ' · HDR' : '' }} × {{ info.videos }}
              </dd>
            </div>
            <div>
              <dt>{{ t('音频编码与轨数', 'Audio tracks') }}</dt>
              <dd>{{ audioText }}</dd>
            </div>
            <div>
              <dt>
                {{
                  info.variable
                    ? t('可变帧率 · 参考', 'Variable · approx.')
                    : t('参考帧率', 'Approx. frame rate')
                }}
              </dt>
              <dd>{{ info.fps ? Number(info.fps.toFixed(2)) + ' fps' : t('未验证', 'Unverified') }}</dd>
            </div>
            <div>
              <dt>{{ t('旋转角度', 'Rotation') }}</dt>
              <dd>{{ info.rotation }}°</dd>
            </div>
          </dl>
        </section>
      </div>
      <aside class="v-side stack">
        <section v-if="info && ready" class="card v-options stack">
          <div class="row spread">
            <h3 class="row">
              <component :is="icons[tool]" />{{
                isCover
                  ? t('封面设置', 'Frame settings')
                  : isTrim
                    ? t('截取设置', 'Trim settings')
                    : t('移除声音', 'Remove sound')
              }}
            </h3>
            <button
              v-if="isTrim && !info.copyIssue"
              class="text-button"
              :disabled="busy"
              @click="whole"
            >
              <RotateCcw />{{ t('重置选区', 'Reset') }}
            </button>
          </div>
          <template v-if="isCover">
            <div class="v-field">
              <label for="capture-position">{{ t('当前时间（秒）', 'Position (seconds)') }}</label>
              <div class="v-nudge">
                <button
                  class="secondary"
                  :disabled="busy || at <= 0"
                  :aria-label="t('后退 0.1 秒', 'Back 0.1 s')"
                  @click="seek(roundTime(at - 0.1))"
                >
                  <Minus />0.1
                </button>
                <input
                  id="capture-position"
                  type="number"
                  inputmode="decimal"
                  :value="roundTime(at)"
                  step="0.001"
                  min="0"
                  :max="duration"
                  :disabled="busy"
                  @focus="pause"
                  @change="selectTime"
                />
                <button
                  class="secondary"
                  :disabled="busy || at >= duration"
                  :aria-label="t('前进 0.1 秒', 'Forward 0.1 s')"
                  @click="seek(roundTime(at + 0.1))"
                >
                  <Plus />0.1
                </button>
              </div>
            </div>
            <div class="v-field">
              <b>{{ t('图片格式', 'Image format') }}</b>
              <div class="segment">
                <button
                  v-for="value in ['jpeg', 'png'] as const"
                  :key="value"
                  :aria-pressed="format === value"
                  :disabled="busy"
                  @click="format = value"
                >
                  {{ value === 'jpeg' ? 'JPG' : 'PNG' }}
                </button>
              </div>
            </div>
            <p class="muted">
              {{ t('按显示方向保存', 'Save in the displayed orientation') }} · {{ info.width }} ×
              {{ info.height }} px
            </p>
            <p v-if="info.hdr" class="warn-text">{{ videoText('hdr') }}</p>
          </template>
          <template v-else-if="isTrim && !info.copyIssue">
            <div class="v-pair">
              <label class="v-field"
                >{{ t('起点（秒）', 'Start (s)')
                }}<input
                  type="number"
                  inputmode="decimal"
                  min="0"
                  :max="duration"
                  step="0.001"
                  :disabled="busy"
                  :value="Number.isFinite(start) ? roundTime(start) : ''"
                  @input="mark('start', entered($event))"
              /></label>
              <label class="v-field"
                >{{ t('终点（秒）', 'End (s)')
                }}<input
                  type="number"
                  inputmode="decimal"
                  min="0"
                  :max="duration"
                  step="0.001"
                  :disabled="busy"
                  :value="Number.isFinite(end) ? roundTime(end) : ''"
                  @input="mark('end', entered($event))"
              /></label>
            </div>
            <div v-if="actual" class="v-range" aria-live="polite">
              <div class="row spread">
                <b>{{ t('实际导出区间', 'Export range') }}</b><span
                  >{{ roundTime(actual.end - actual.start) }} {{ t('秒', 's') }}</span
                >
              </div>
              <strong>{{ clockTime(actual.start) }} – {{ clockTime(actual.end) }}</strong>
              <p v-if="adjusted">
                {{
                  t(
                    '已向内对齐关键帧，比所选范围短 ' + roundTime(lost) + ' 秒。',
                    'Snapped inward to keyframes. The clip is ' + roundTime(lost) + ' s shorter.',
                  )
                }}
              </p>
              <p v-else>
                {{
                  t(
                    '已对齐安全边界，不包含选区外的片段。',
                    'Aligned to safe boundaries inside your selection.',
                  )
                }}
              </p>
            </div>
            <div v-if="!actual && info.boundaries.length" class="v-key-hint">
              <b>{{ t('可用边界（秒）', 'Safe boundaries (s)') }}</b>
              <p>{{ boundsText }}</p>
            </div>
            <label v-if="adjusted" class="v-check"
              ><input type="checkbox" v-model="confirmed" :disabled="busy" />{{
                t('确认按实际区间导出', 'Confirm the adjusted range')
              }}</label
            >
            <label v-if="info.audio.length" class="v-check"
              ><input type="checkbox" v-model="mute" :disabled="busy" />{{
                t('同时去声音', 'Remove audio')
              }}</label
            >
            <p v-else class="muted">{{ videoText('noAudio') }}</p>
          </template>
          <template v-else-if="tool === 'mute' && !block">
            <div class="v-range v-sound">
              <AudioLines />
              <div>
                <b>{{
                  t(
                    '将移除 ' + info.audio.length + ' 条音轨',
                    info.audio.length === 1
                      ? 'Remove the audio track'
                      : 'Remove all ' + info.audio.length + ' audio tracks',
                  )
                }}</b>
                <p>{{ audioText }} · {{ clockTime(info.duration) }}</p>
              </div>
            </div>
            <p class="muted">
              {{
                t(
                  '预览已静音。原片保持不变，下载的 MP4 将不含任何音轨。',
                  'Preview is muted. The new MP4 will have no audio tracks. The original stays intact.',
                )
              }}
            </p>
          </template>
          <p v-if="block" class="v-warning" role="status">
            {{ videoText(block) }}
            {{ block === 'tooLarge' ? t('本机上限 ', 'Device limit ') + maxSize : '' }}
          </p>
          <p class="v-warning error" role="alert" v-if="fault">{{ videoText(fault) }}</p>
          <button v-if="!busy" class="primary v-run" :disabled="!canRun" @click="run">
            <component :is="result ? RotateCcw : icons[tool]" />{{
              result
                ? isCover
                  ? t('重新截取', 'Capture again')
                  : t('重新导出', 'Export again')
                : runText
            }}
          </button>
          <div class="v-footnote row" v-if="!isCover && !info.copyIssue">
            <ShieldCheck />
            <p>
              {{
                t(
                  '输出 MP4，画面不重新编码。仅保留选定的音视频轨。分享前请检查画面中的隐私信息。',
                  'MP4 output copies the video without re-encoding. Only selected video and audio tracks are kept. Review visible private details before sharing.',
                )
              }}
            </p>
          </div>
        </section>
        <section v-if="progress" class="card v-progress stack" role="status">
          <div class="row spread">
            <b>{{ progressText(progress.stage) }}</b>{{ progress.value }}%
          </div>
          <progress
            max="100"
            :value="progress.value"
            :aria-label="progressText(progress.stage)"
          ></progress>
          <button class="danger" @click="cancel"><Square />{{ t('取消任务', 'Cancel task') }}</button>
        </section>
        <section
          ref="resultPanel"
          tabindex="-1"
          v-if="result"
          class="card v-result stack"
          aria-live="polite"
        >
          <div class="row spread">
            <h3 class="row good"><CheckCircle2 />{{ t('成品检查通过', 'Checks passed') }}</h3>
            <button class="icon-button" :aria-label="t('移除成品', 'Discard result')" @click="discard">
              <X />
            </button>
          </div>
          <video
            v-if="result.movie"
            ref="outputPreview"
            :src="result.url"
            controls
            playsinline
            preload="auto"
            :aria-label="t('成品预览', 'Output preview')"
            @play="pause"
          ></video>
          <img v-else :src="result.url" :alt="t('已截取的封面', 'Captured frame')" />
          <div class="v-summary">
            <strong class="cut" :title="result.file.name">{{ result.file.name }}</strong>
            <div>
              {{ result.width }} × {{ result.height }} · {{ formatSize(result.file.size) }} ·
              {{ result.file.size.toLocaleString() }} B
            </div>
            <div v-if="result.movie">
              {{ clockTime(result.movie.duration) }} · H.264 · {{ result.movie.audio }}
              {{ t('条音轨', result.movie.audio === 1 ? 'audio track' : 'audio tracks') }}
            </div>
            <div v-if="result.movie">
              {{
                t(
                  '已核对 ' + result.movie.packets + ' 个视频包，并抽查首、中、尾画面。',
                  result.movie.packets + ' video packets verified. Start, middle and end decoded.',
                )
              }}
            </div>
            <div v-else>{{ t('截取时间', 'Position') }} {{ clockTime(result.at ?? 0) }}</div>
          </div>
          <a class="primary v-download" :href="result.url" :download="result.file.name"
            ><Download />{{
              result.movie ? t('下载视频', 'Download MP4') : t('下载封面', 'Download frame')
            }}</a
          >
          <div class="v-pair" v-if="result.movie">
            <button class="secondary" @click="emit('open', 'video-compress', [result.file])">
              {{ t('压缩成品', 'Compress clip') }}
            </button>
            <button class="secondary" @click="emit('open', 'gif', [result.file])">
              {{ t('制作 GIF', 'Create GIF') }}
            </button>
          </div>
          <div class="v-pair" v-if="!result.movie">
            <button class="secondary" @click="sendCover('compress')">
              <ImageDown />{{ tr(getTool('compress').title) }}
            </button>
            <button class="secondary" @click="sendCover('resize')">
              {{ tr(getTool('resize').title) }}
            </button>
          </div>
          <p class="hint">
            {{
              t(
                '离开工具会释放成品，请及时下载。',
                'Download now. Leaving this tool releases the result.',
              )
            }}
          </p>
        </section>
        <section class="card v-options stack" v-if="sourceIssue && !busy && file">
          <h3>{{ t('换一个视频', 'Choose another video') }}</h3>
          <p class="muted">
            {{ t('建议使用单视频轨 H.264 MP4。', 'A single H.264 video track in MP4 is recommended.') }}
          </p>
          <button class="secondary" @click="clear">{{ t('清空并重选', 'Clear selection') }}</button>
        </section>
      </aside>
    </div>
  </section>
</template>
