<script setup lang="ts">
import { computed, ref, shallowRef, watch, onBeforeUnmount, nextTick } from 'vue'
import {
  AudioLines,
  Download,
  Play,
  Volume2,
  Headphones,
  SlidersHorizontal,
  FileText,
  Trash2,
} from '@lucide/vue'
import { busy, t, notify } from '../../state'
import { fileStem, download, formatSize } from '../../core/files'
import { clockTime } from '../../core/video/model'
import { runMedia } from '../../core/studio/engine'
import type { MediaOutput } from '../../core/studio/model'
import { packState } from '../../core/packs'
import { pronunciation, phrases, joinPcm } from '../../core/speech/words'
import { recognizer } from '../../core/speech/engine'
import { fileUrl, useStudio, textInput } from './context'
import FilePicker from '../FilePicker.vue'
import PackPanel from './PackPanel.vue'
const { d, add, run, job } = useStudio()
const area = ref<HTMLTextAreaElement>()
const selected = ref('')
const normalized = computed(() => (d.pronounce ? pronunciation(d.text) : d.text))
const lines = computed(() => phrases(normalized.value))
const output = shallowRef<MediaOutput>()
const preview = ref(false),
  player = ref<HTMLAudioElement>()
const failed = ref(0)
const src = fileUrl(() => output.value?.blob)
const cache = new Map<string, Float32Array>()
const speedKey = (s: string) => d.speed + '|' + s
const saved = ref(0)
const name = computed(() => (d.file ? fileStem(d.file.name) : t('文字朗读', 'Narration')))
const resultBox = ref<HTMLElement>()
const blocked = computed(
  () => !packState.tts.ready || !lines.value.length || d.text.length > 5000 || lines.value.length > 180,
)
function selection() {
  const field = area.value
  selected.value = field ? field.value.slice(field.selectionStart, field.selectionEnd).trim() : ''
}
function editSample() {
  const text = t(
    '今天下午三点，我们在会议室讨论文件处理方案。请提前十分钟到达。\n请核对申请编号 0012，金额是 1,280 元。',
    'The FileKit meeting starts this afternoon. Please arrive ten minutes early.',
  )
  if (d.text.trim()) add([textInput(text, 'FileKit')])
  else d.text = text
}
watch(
  () => [d.text, d.gap, d.speed, d.pronounce],
  () => {
    player.value?.pause()
    output.value = undefined
    selected.value = ''
    job.error = ''
    failed.value = 0
    const active = new Set(lines.value.map(speedKey))
    for (const key of cache.keys()) if (!active.has(key)) cache.delete(key)
    saved.value = cache.size
  },
)
watch(
  () => packState.tts.ready,
  (on) => {
    if (!on) {
      cache.clear()
      saved.value = 0
    }
  },
)
onBeforeUnmount(() => {
  cache.clear()
  player.value?.pause()
})
async function synth(short: boolean) {
  const focus = selected.value
  const list = short
    ? focus
      ? phrases(d.pronounce ? pronunciation(focus) : focus).slice(0, 3)
      : lines.value.slice(0, 1)
    : lines.value
  if (!list.length) return
  failed.value = 0
  output.value = undefined
  await run(
    'model',
    async (signal, p) => {
      let engine: Awaited<ReturnType<typeof recognizer>> | undefined
      const parts: Float32Array[] = []
      let total = 0
      try {
        for (const [index, line] of list.entries()) {
          signal.throwIfAborted()
          const key = speedKey(line)
          let samples = cache.get(key)
          if (!samples) {
            if (!engine) engine = await recognizer('tts', signal)
            job.details = index + 1 + ' / ' + list.length
            p('tts', 0.1 + (0.72 * index) / list.length)
            try {
              samples = await engine.generate(line, d.speed)
            } catch (e) {
              if (!signal.aborted) failed.value = index + 1
              throw e
            }
            if (!focus || !short) cache.set(key, samples)
          }
          total += samples.length
          if (total > 16000 * 1200) throw Error('length')
          parts.push(samples)
        }
      } finally {
        engine?.close()
        saved.value = cache.size
      }
      job.details = ''
      const samples = joinPcm(parts, d.gap)
      const result = await runMedia({ action: 'mp3', samples }, signal, (stage, n) =>
        p(stage, 0.83 + n * 0.17),
      )
      signal.throwIfAborted()
      output.value = result
      preview.value = short
    },
    !short,
  )
  await nextTick()
  if (output.value) {
    resultBox.value?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    if (short)
      await player.value?.play().catch(() => notify(t('点击播放器试听', 'Press play to listen.')))
  }
}
function save() {
  if (output.value)
    download({ name: name.value + (preview.value ? '_preview' : '') + '.mp3', blob: output.value.blob })
}
</script>
<template>
  <div class="s-columns">
    <div class="stack">
      <article class="card s-panel stack voice-input">
        <div class="row spread wrap">
          <h3><FileText />{{ t('朗读稿', 'Script') }}</h3>
          <div class="row wrap s-actions">
            <button class="link" @click="editSample" :disabled="busy">
              {{ t('填入示例', 'Use sample') }}</button
            ><FilePicker tool="tts" small v-if="!busy" @selected="add" />
          </div>
        </div>
        <label class="field">
          <textarea
            ref="area"
            v-model="d.text"
            :disabled="busy"
            data-testid="script"
            :aria-label="t('朗读文字', 'Narration script')"
            :placeholder="
              t(
                '在此输入或粘贴文字，也可以从转写稿、扫描 PDF 或 TXT 文件导入。',
                'Enter or paste text, import a TXT file, or use a transcript or scanned document.',
              )
            "
            @select="selection"
            @keyup="selection"
            @mouseup="selection"
          />
        </label>
        <div class="row spread wrap">
          <small :class="d.text.length > 5000 || lines.length > 180 ? 'error' : 'muted'"
            >{{ d.text.length }} / 5000 {{ t('字符', 'chars') }} · {{ lines.length }} / 180
            {{ t('段', 'segments') }}</small
          >
          <button v-if="d.text.trim() && !d.file" class="text-button" :disabled="busy" @click="add([])">
            <Trash2 />{{ t('清空', 'Clear') }}
          </button>
        </div>
        <div class="s-readback">
          <label class="row s-checkbox"
            ><input type="checkbox" v-model="d.pronounce" :disabled="busy" />{{
              t('按中文读出数字、编号和金额', 'Read numbers and amounts in Chinese')
            }}</label
          >
          <details v-if="d.text.trim()">
            <summary>{{ t('查看实际读法', 'See pronunciation') }}</summary>
            <p>{{ normalized }}</p>
          </details>
          <p class="hint" v-else>
            {{
              t(
                '例如，编号 0012 会读作“编号 零零一二”。',
                'For example, ID 0012 is read digit by digit.',
              )
            }}
          </p>
        </div>
        <div class="row spread wrap" v-if="d.text.trim()">
          <small class="hint">{{
            saved
              ? t('可复用 ' + saved + ' 段音频', saved + ' reusable segments')
              : t('选中文字可试听前 3 段。', 'Select text to preview up to 3 segments.')
          }}</small>
          <button
            class="link"
            @click="download({ name: name + '.txt', blob: textInput(d.text, name) })"
          >
            <Download />{{ t('保存原稿', 'Save draft') }}
          </button>
        </div>
      </article>
      <div v-if="output" class="card s-panel stack s-result" data-testid="result" ref="resultBox">
        <div class="row spread wrap">
          <h2>
            <AudioLines />{{ preview ? t('试听片段', 'Preview clip') : t('朗读成品', 'Narration') }}
          </h2>
          <b>{{ clockTime(output.seconds, 2) }} · {{ formatSize(output.blob.size) }}</b>
        </div>
        <audio ref="player" :src="src" controls />
        <div class="row spread wrap">
          <small class="muted"
            >MP3 · 64 kb/s · {{ output.rate! / 1000 }} kHz · {{ t('单声道', 'Mono') }}</small
          >
          <button class="primary" data-testid="download" @click="save">
            <Download />{{
              preview ? t('下载试听 MP3', 'Save preview MP3') : t('下载 MP3', 'Download MP3')
            }}
          </button>
        </div>
      </div>
    </div>
    <aside class="stack">
      <div class="card s-panel stack">
        <h3><SlidersHorizontal />{{ t('朗读设置', 'Voice settings') }}</h3>
        <div class="s-profile row">
          <span><Volume2 /></span>
          <div>
            <b>{{ t('清柔女声', 'Soft female voice') }}</b>
            <p class="hint">
              {{ t('普通话 · 支持常用英文混读', 'Mandarin · Supports mixed English') }}
            </p>
          </div>
        </div>
        <fieldset class="stack" :disabled="busy">
          <label class="field"
            ><span class="row spread"
              >{{ t('语速', 'Speed') }}<b>{{ Number(d.speed).toFixed(2) }}×</b></span
            ><input type="range" min="0.8" max="1.2" step="0.05" v-model.number="d.speed"
          /></label>
          <label class="field"
            ><span class="row spread"
              >{{ t('句间停顿', 'Pause between segments') }}<b>{{ d.gap }} ms</b></span
            ><input type="range" min="0" max="1000" step="20" v-model.number="d.gap"
          /></label>
          <p class="s-warning" v-if="failed">
            {{
              t(
                '第 ' + failed + ' 段未成功，可修改该段后重试。',
                'Segment ' + failed + ' failed. Edit it and try again.',
              )
            }}
          </p>
          <button class="secondary" data-testid="listen" :disabled="blocked" @click="synth(true)">
            <Headphones />{{
              selected ? t('试听选区', 'Preview selection') : t('试听首句', 'Preview first phrase')
            }}
          </button>
          <button class="primary" data-testid="run" :disabled="blocked" @click="synth(false)">
            <Play />{{ t('生成完整 MP3', 'Generate full MP3') }}
          </button>
        </fieldset>
      </div>
      <PackPanel id="tts" />
    </aside>
  </div>
</template>
