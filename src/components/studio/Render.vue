<script setup lang="ts">
import { computed, shallowRef, ref, nextTick, watch } from 'vue'
import {
  ArrowRight,
  Download,
  CheckCircle2,
  TriangleAlert,
  SlidersHorizontal,
  Play,
  Captions,
} from '@lucide/vue'
import { busy, t, recordTask } from '../../state'
import { fileStem, formatSize, download } from '../../core/files'
import {
  budget,
  dimensions,
  gifFrames,
  inRange,
  outputName,
  type MediaOutput,
  type Trial,
} from '../../core/studio/model'
import { deviceLimits } from '../../core/video/engine'
import { runMedia } from '../../core/studio/engine'
import { fileUrl, useStudio, tracks, describeError } from './context'
import SourcePlayer from './SourcePlayer.vue'
import TrackChoice from './TrackChoice.vue'
const { d, job, run, open } = useStudio()
const info = d.info!,
  o = d.config,
  file = d.file!
const compress = d.tool === 'video-compress',
  gif = d.tool === 'gif',
  extract = d.tool === 'extract'
const result = shallowRef<MediaOutput>()
const sample = shallowRef<Trial>()
async function testRate() {
  sample.value = undefined
  await run('trial', async (signal, p) => {
    const trial = await runMedia(
      { action: 'trial', file, config: { ...o }, limits: deviceLimits() },
      signal,
      p,
    )
    signal.throwIfAborted()
    sample.value = trial
  })
}
const done = ref<HTMLElement>()
const output = fileUrl(() => result.value?.blob)
const size = computed(() => dimensions(info, o))
const limit = computed(() => budget(info, o))
const original = computed(
  () =>
    compress &&
    limit.value.total >= file.size &&
    !o.mute &&
    !o.fpsLimit &&
    size.value.width === info.width &&
    size.value.height === info.height,
)
const over = computed(() => !!(compress && result.value && result.value.blob.size > limit.value.total))
const frameCount = computed(() => {
  try {
    return gifFrames(o).length
  } catch {
    return 0
  }
})
const selected = computed(() => info.audio.find((a) => a.number === o.track))
const error = computed(() => {
  if (extract) return !selected.value ? 'noAudio' : !inRange(o, info.duration) ? 'range' : ''
  if (!info.videos) return 'noVideo'
  if (info.videos > 1) return 'tracks'
  if (info.hdr) return 'hdr'
  if (!['avc', 'vp8', 'vp9', 'av1'].includes(info.codec)) return 'codec'
  if (gif)
    return !frameCount.value || !inRange(o, info.duration)
      ? 'range'
      : frameCount.value * size.value.width * size.value.height > 48_000_000
        ? 'pixels'
        : ''
  if (compress && !original.value && limit.value.rate < 32000) return 'budget'
  if (compress && !original.value && !info.avc) return 'codec'
  if (
    d.tool === 'video-convert' &&
    (o.format === 'mp4' ? !info.avc && info.codec !== 'avc' : !info.vp9 && info.codec !== 'vp9')
  )
    return 'codec'
  return ''
})
const canCopy = computed(
  () =>
    !o.fpsLimit &&
    size.value.width === info.width &&
    size.value.height === info.height &&
    info.codec === (o.format === 'mp4' ? 'avc' : 'vp9') &&
    (o.mute || info.audio.every((a) => a.codec === (o.format === 'mp4' ? 'aac' : 'opus'))),
)
const estimate = computed(() => {
  const a = selected.value
  if (!a) return 0
  const length = Math.min(o.end - o.start, a.duration)
  const full = o.start === 0 && o.end >= info.duration - 0.001
  if (o.audioType === 'm4a' && a.codec === 'aac' && full) return a.bytes
  return Math.max(
    0,
    Math.round(length * (o.audioType === 'wav' ? 2 * a.channels * a.rate : o.bitrate / 8)),
  )
})
const action = computed(() =>
  compress
    ? original.value
      ? t('检查原件', 'Check original')
      : t('开始压缩', 'Compress video')
    : gif
      ? t('生成 GIF', 'Create GIF')
      : extract
        ? t('提取音频', 'Extract audio')
        : t('开始转换', 'Convert video'),
)
watch(o, () => {
  result.value = undefined
  sample.value = undefined
  job.error = ''
})
const number = (n: number) => n.toLocaleString('en-US')
async function process() {
  if (error.value) return
  result.value = undefined
  await run('read', async (signal, progress) => {
    const r = await runMedia(
      { action: 'render', file, config: { ...o }, limits: deviceLimits() },
      signal,
      progress,
    )
    if (r.ext === 'gif') {
      const url = URL.createObjectURL(r.blob)
      try {
        const img = new Image()
        img.src = url
        await img.decode()
        if (img.naturalWidth !== r.width || img.naturalHeight !== r.height) throw Error('verification')
      } finally {
        URL.revokeObjectURL(url)
      }
    }
    signal.throwIfAborted()
    result.value = r
    recordTask({
      tool: d.tool,
      total: 1,
      count: over.value ? 0 : 1,
      errors: 0,
      rejected: over.value ? 1 : 0,
      results: [],
    })
  })
  await nextTick()
  done.value?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
}
function save() {
  const r = result.value!
  download({
    blob: r.blob,
    name: r.kept
      ? file.name
      : fileStem(file.name) + (over.value ? '_over-limit' : '_' + d.tool) + '.' + r.ext,
  })
}
function transcribe() {
  const next = new File([file], file.name, { type: file.type, lastModified: file.lastModified })
  tracks.set(next, { track: o.track, start: o.start, end: o.end })
  open('transcribe', [next])
}
</script>
<template>
  <div class="s-columns">
    <div class="stack">
      <SourcePlayer :range="gif || extract" :audio="extract" />
      <article
        v-if="result"
        ref="done"
        class="card s-panel s-result stack"
        :class="{ over }"
        data-testid="result"
      >
        <div class="row spread wrap">
          <h2>
            <component :is="over ? TriangleAlert : CheckCircle2" />{{
              over
                ? t('超出上限', 'Above limit')
                : result.kept
                  ? t('原件已符合要求', 'Original meets requirements')
                  : compress
                    ? t('已达标', 'Within limit')
                    : t('已完成', 'Ready')
            }}
          </h2>
          <strong>{{ result.ext.toUpperCase() }} · {{ number(result.blob.size) }} B</strong>
        </div>
        <p v-if="over" class="s-warning">
          {{ t('超出', 'Over by') }} {{ number(result.blob.size - limit.total) }}
          {{
            t(
              '字节。可缩小尺寸、提高上限或缩短视频。',
              'bytes. Reduce resolution, raise the limit or shorten the video.',
            )
          }}
        </p>
        <p class="muted" v-if="result.kept">
          {{ t('无需重新编码，保留原始文件。', 'No encoding needed. Your original is unchanged.') }}
        </p>
        <template v-else>
          <img v-if="gif" :src="output" alt="GIF" />
          <audio v-else-if="extract" :src="output" controls />
          <video v-else :src="output" playsinline controls preload="metadata" />
          <p class="muted">
            <span v-if="result.width">{{ result.width }} × {{ result.height }} · </span
            >{{ result.seconds.toFixed(2) }} s
            <template v-if="result.frames"> · {{ result.frames }} {{ t('帧', 'frames') }}</template>
            <template v-if="result.rate">
              · {{ result.rate / 1000 }} kHz · {{ result.channels }} ch</template
            >
            <template v-if="!extract && !gif">
              · {{ result.audio }} {{ t('条音轨', 'audio tracks') }}</template
            >
            <template v-if="result.copied"> · {{ t('原轨逐包一致', 'Verified packet copy') }}</template>
            <template v-if="compress"> · {{ result.attempts }} {{ t('次编码', 'passes') }}</template>
          </p>
        </template>
        <button :class="over ? 'secondary' : 'primary'" @click="save" data-testid="download">
          <Download />{{ over ? t('仍然保存超限版', 'Save over-limit file') : t('下载', 'Download') }}
          {{ result.ext.toUpperCase() }}
        </button>
      </article>
    </div>
    <aside class="card s-panel stack">
      <h3><SlidersHorizontal />{{ t('输出设置', 'Output settings') }}</h3>
      <fieldset class="stack" :disabled="busy">
        <template v-if="compress">
          <div class="field">
            <label for="target-bytes">{{ t('文件大小上限', 'File size limit') }}</label>
            <div class="s-unit">
              <input id="target-bytes" type="number" step="any" min="0" v-model.number="o.target" />
              <select v-model="o.unit" :aria-label="t('计量单位', 'Unit')">
                <option>MB</option>
                <option>MiB</option>
                <option value="B">{{ t('字节', 'Bytes') }}</option>
              </select>
            </div>
            <div class="segment">
              <button
                v-for="n in [2, 10, 25, 50]"
                :key="n"
                :aria-pressed="o.unit === 'MB' && o.target === n"
                @click="
                  () => {
                    o.unit = 'MB'
                    o.target = n
                  }
                "
              >
                {{ n }} MB
              </button>
            </div>
          </div>
          <div class="s-summary">
            <div class="row spread">
              <span>{{ t('当前大小', 'Original') }}</span><b>{{ number(file.size) }} B</b>
            </div>
            <div class="row spread">
              <span>{{ t('目标上限', 'Limit') }}</span><b>{{ number(limit.total) }} B</b>
            </div>
            <template v-if="!original">
              <div class="row spread">
                <span>{{ t('音频预算', 'Audio budget') }}</span><b>{{ number(limit.sound) }} B</b>
              </div>
              <div class="row spread">
                <span>{{ t('视频目标码率', 'Target video rate') }}</span><b
                  >{{ Math.max(0, Math.floor(limit.rate / 1000)) }} kb/s</b
                >
              </div>
            </template>
            <small v-else>{{ t('原文件已小于或等于上限。', 'Already within the limit.') }}</small>
          </div>
        </template>
        <template v-if="gif">
          <div class="s-pair">
            <label class="field"
              >{{ t('宽度', 'Width')
              }}<select v-model.number="o.width">
                <option v-for="n in [240, 320, 480, 640]" :key="n" :value="n">{{ n }} px</option>
              </select></label
            >
            <label class="field"
              >{{ t('帧率', 'Frame rate')
              }}<select v-model.number="o.fps">
                <option v-for="n in 11" :key="n" :value="n + 4">{{ n + 4 }} fps</option>
              </select></label
            >
            <label class="field"
              >{{ t('颜色数量', 'Palette')
              }}<select v-model.number="o.colors">
                <option v-for="n in [32, 64, 128, 256]" :key="n" :value="n">{{ n }}</option>
              </select></label
            >
            <label class="field"
              >{{ t('播放次数', 'Playback')
              }}<select v-model.number="o.repeat">
                <option :value="0">{{ t('无限循环', 'Loop forever') }}</option>
                <option :value="-1">{{ t('只播一次', 'Play once') }}</option>
                <option :value="2">{{ t('播放三次', 'Play 3 times') }}</option>
                <option :value="4">{{ t('播放五次', 'Play 5 times') }}</option>
              </select></label
            >
          </div>
          <div class="s-summary">
            {{ size.width }} × {{ size.height }} · {{ frameCount }} {{ t('帧', 'frames') }}
            <p>
              {{
                t('动图无声，最长 10 秒、最多 150 帧。', 'Silent GIF. Up to 10 seconds and 150 frames.')
              }}
            </p>
          </div>
        </template>
        <template v-else-if="extract">
          <TrackChoice />
          <div class="field">
            {{ t('音频格式', 'Format') }}
            <div class="segment">
              <button
                v-for="fmt in ['mp3', 'm4a', 'wav'] as const"
                :key="fmt"
                :aria-pressed="o.audioType === fmt"
                @click="o.audioType = fmt"
              >
                {{ fmt.toUpperCase() }}
              </button>
            </div>
          </div>
          <label
            class="field"
            v-if="
              o.audioType !== 'wav' &&
              !(
                o.audioType === 'm4a' &&
                selected?.codec === 'aac' &&
                !o.start &&
                o.end === info.duration
              )
            "
            >{{ t('音频码率', 'Audio bitrate')
            }}<select v-model.number="o.bitrate">
              <option v-for="n in [64, 96, 128, 192, 256]" :key="n" :value="n * 1000">
                {{ n }} kb/s
              </option>
            </select></label
          >
          <p class="s-summary" v-if="estimate">
            {{
              o.audioType === 'wav'
                ? 'PCM · 16 bit'
                : o.audioType === 'mp3'
                  ? 'MP3'
                  : selected?.codec === 'aac' && !o.start && o.end === info.duration
                    ? t('优先复制 AAC 原轨', 'Prefer original AAC')
                    : 'AAC'
            }}
            · {{ t('约', 'About') }} {{ formatSize(estimate) }}
          </p>
        </template>
        <template v-else>
          <template v-if="!compress">
            <div class="field">
              {{ t('视频格式', 'Video format') }}
              <div class="segment">
                <button :aria-pressed="o.format === 'mp4'" @click="o.format = 'mp4'">MP4</button
                ><button :aria-pressed="o.format === 'webm'" @click="o.format = 'webm'">WebM</button>
              </div>
            </div>
            <p class="s-summary">
              {{ o.format === 'mp4' ? 'H.264 · AAC' : 'VP9 · Opus' }}<br />{{
                canCopy
                  ? t('优先复制兼容轨道，避免重复压缩。', 'Prefer copying compatible tracks.')
                  : t('需要重新编码，画质可能变化。', 'Re-encoding can affect quality.')
              }}
            </p>
            <label
              v-if="
                (!canCopy && info.codec !== (o.format === 'mp4' ? 'avc' : 'vp9')) ||
                o.shortSide ||
                o.fpsLimit
              "
              class="field"
              >{{ t('视频目标码率', 'Video bitrate')
              }}<select v-model.number="o.quality">
                <option v-for="n in [0.5, 1, 2, 4, 8]" :key="n" :value="n * 1e6">{{ n }} Mb/s</option>
              </select></label
            >
          </template>
          <div class="s-pair">
            <label class="field"
              >{{ t('分辨率', 'Resolution')
              }}<select v-model.number="o.shortSide">
                <option :value="0">{{ t('原尺寸', 'Original') }}</option>
                <option
                  v-for="n in [1080, 720, 480, 360, 240]"
                  :key="n"
                  :value="n"
                  :disabled="Math.min(info.width, info.height) <= n"
                >
                  {{ n }}p
                </option>
              </select></label
            >
            <label class="field"
              >{{ t('最高帧率', 'Frame rate limit')
              }}<select v-model.number="o.fpsLimit">
                <option :value="0">{{ t('原帧率', 'Original') }}</option>
                <option v-for="n in [30, 24, 15]" :key="n" :value="n" :disabled="info.fps <= n">
                  {{ n }} fps
                </option>
              </select></label
            >
          </div>
          <label v-if="info.audio.length" class="row s-checkbox"
            ><input type="checkbox" v-model="o.mute" />{{
              t('移除全部音轨', 'Remove all audio tracks')
            }}</label
          >
          <p class="hint">
            {{ size.width }} × {{ size.height }} · {{ o.mute ? 0 : info.audio.length }}
            {{ t('条音轨', 'audio tracks') }}<br />{{
              compress
                ? original
                  ? t('保留原格式与全部轨道。', 'Keeps original format and tracks.')
                  : t(
                      '输出 MP4。预留 5% 空间，超限时最多重试一次。',
                      'MP4 output. Reserves 5% and retries at most once.',
                    )
                : t(
                    '转码或重新封装时不保留字幕、附件和数据轨。',
                    'Subtitles, attachments and data tracks are excluded from conversions.',
                  )
            }}
          </p>
        </template>
        <template v-if="compress && !original && !error">
          <button class="link" @click="testRate" data-testid="trial">
            {{ t('试编片段，估算体积和耗时', 'Estimate size and time from a sample') }}
          </button>
          <p v-if="sample" class="hint" data-testid="estimate">
            {{ t('取样起点', 'Sample starts') }} {{ sample.ranges.join(' s · ') }} s ·
            {{ t('估算约', 'Estimate') }} {{ formatSize(sample.size) }} / {{ sample.elapsed }} s ·
            {{ t('以实际成品为准', 'Actual output may vary') }}
          </p>
        </template>
        <p class="error" v-if="error && error !== 'noAudio'">{{ describeError(error) }}</p>
        <button class="primary" :disabled="!!error" data-testid="run" @click="process">
          <Play />{{ action }}
        </button>
        <button v-if="extract" class="secondary" :disabled="!!error" @click="transcribe">
          <Captions />{{ t('直接转写原始音轨', 'Transcribe source audio') }}<ArrowRight />
        </button>
        <p class="hint" v-if="!extract && !gif">
          {{ t('本机编码能力', 'Local encoders') }} · H.264 {{ info.avc ? '✓' : '–' }} · VP9
          {{ info.vp9 ? '✓' : '–' }} · {{ outputName(info.codec) }}
        </p>
      </fieldset>
    </aside>
  </div>
</template>
