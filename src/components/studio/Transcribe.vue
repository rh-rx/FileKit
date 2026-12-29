<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import {
  AudioLines,
  Download,
  Headphones,
  Plus,
  Scissors,
  Merge,
  Speech,
  Trash2,
  Subtitles,
  ArrowRight,
} from '@lucide/vue'
import { busy, t, recordTask } from '../../state'
import { download, fileStem } from '../../core/files'
import { inRange } from '../../core/studio/model'
import { runMedia } from '../../core/studio/engine'
import { deviceLimits } from '../../core/video/engine'
import { recognizer } from '../../core/speech/engine'
import { subtitles, correctCues, timestamp, type Cue } from '../../core/speech/words'
import { packState } from '../../core/packs'
import { useStudio, textInput } from './context'
import SourcePlayer from './SourcePlayer.vue'
import PackPanel from './PackPanel.vue'
import TrackChoice from './TrackChoice.vue'
import Modal from '../Modal.vue'
const { d, run, open } = useStudio()
const meta = d.info!,
  o = d.config,
  file = d.file!
const player = ref<InstanceType<typeof SourcePlayer>>()
const review = ref<HTMLElement>()
const replace = ref(false),
  empty = ref(false)
const times = ref(false),
  zero = ref(false)
const duration = Math.round(meta.duration * 1000)
const valid = computed(() => correctCues(d.cues, duration))
const split = ref<{ index: number; text: string; ms: number }>()
const track = computed(() => meta.audio.find((a) => a.number === o.track))
const canRun = computed(
  () =>
    track.value?.decodable &&
    packState.asr.ready &&
    inRange(o, meta.duration) &&
    o.end - o.start <= 1800.001,
)
const reviewed = computed(() =>
  d.cues
    .map((c) => c.text.trim())
    .filter(Boolean)
    .join('\n'),
)
function start() {
  if (d.cues.length) replace.value = true
  else void process()
}
async function process() {
  replace.value = false
  empty.value = false
  player.value?.stop()
  await run('audio', async (signal, p) => {
    const { samples, offset } = await runMedia(
      {
        action: 'pcm',
        file,
        track: o.track,
        range: { start: o.start, end: o.end },
        limits: deviceLimits(),
      },
      signal,
      (_stage, n) => p('audio', n * 0.18),
    )
    p('model', 0.2)
    const engine = await recognizer('asr', signal, d.lang, d.strong)
    try {
      p('transcribe', 0.28)
      const cues = await engine.transcribe(samples, offset, (n) => p('transcribe', 0.28 + 0.72 * n))
      signal.throwIfAborted()
      for (const cue of cues) {
        cue.end = Math.min(cue.end, Math.round(o.end * 1000), duration)
      }
      if (!cues.length) {
        empty.value = true
        return
      }
      if (!correctCues(cues, duration)) throw Error('cues')
      d.cues = cues
      d.cueTrack = o.track
      d.origin = Math.round(o.start * 1000)
      recordTask({ tool: d.tool, total: 1, count: 1, errors: 0, results: [] })
    } finally {
      engine.close()
    }
  })
  await nextTick()
  review.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}
function update(c: Cue, field: 'start' | 'end', e: Event) {
  const input = e.target as HTMLInputElement
  if (Number.isFinite(input.valueAsNumber)) c[field] = Math.round(input.valueAsNumber * 1000)
  else input.value = String(c[field] / 1000)
}
function combine(index: number) {
  const a = d.cues[index],
    b = d.cues[index + 1]
  a.text =
    a.text.trim() +
    (/[a-z0-9.!?]$/i.test(a.text.trim()) && /^[a-z]/i.test(b.text.trim()) ? ' ' : '') +
    b.text.trim()
  a.end = b.end
  d.cues.splice(index + 1, 1)
}
function splitCue(index: number) {
  const c = d.cues[index]
  const now = Math.round((player.value?.now ?? 0) * 1000)
  const pos = Math.floor(c.text.length / 2)
  split.value = {
    index,
    ms: (now > c.start && now < c.end ? now : Math.floor((c.start + c.end) / 2)) / 1000,
    text: c.text.slice(0, pos) + '\n' + c.text.slice(pos),
  }
}
function confirmSplit() {
  if (!split.value) return
  const { index, text, ms } = split.value
  const c = d.cues[index]
  const [a, ...b] = text.split('\n')
  const value = Math.round(ms * 1000)
  if (!a.trim() || !b.join('').trim() || value <= c.start || value >= c.end || !Number.isFinite(value))
    return
  d.cues.splice(
    index,
    1,
    { start: c.start, end: value, text: a.trim() },
    { start: value, end: c.end, text: b.join('\n').trim() },
  )
  split.value = undefined
}
function insert() {
  const start = d.cues.at(-1)?.end ?? Math.floor(o.start * 1000)
  if (start >= duration) return
  d.cues.push({ start, end: Math.min(start + 3000, duration), text: '' })
}
function listen(c: Cue) {
  player.value?.listen(
    Math.max(0, c.start / 1000 - 0.15),
    Math.min(meta.duration, c.end / 1000 + 0.15),
    d.cueTrack ?? o.track,
  )
}
function save(fmt: 'txt' | 'srt' | 'vtt') {
  const content =
    fmt === 'txt' && !times.value
      ? reviewed.value
      : subtitles(d.cues, fmt, times.value, zero.value ? Math.min(d.origin, d.cues[0].start) : 0)
  download({
    name: fileStem(file.name) + '.' + fmt,
    blob: new Blob([content], {
      type: fmt === 'vtt' ? 'text/vtt;charset=utf-8' : 'text/plain;charset=utf-8',
    }),
  })
}
</script>
<template>
  <div class="stack">
    <div class="s-columns">
      <SourcePlayer audio range ref="player" />
      <aside class="stack">
        <div class="card s-panel stack">
          <h3><AudioLines />{{ t('转写设置', 'Transcription settings') }}</h3>
          <fieldset class="stack" :disabled="busy">
            <TrackChoice />
            <label class="field"
              >{{ t('语音语言', 'Spoken language')
              }}<select v-model="d.lang">
                <option value="auto">{{ t('自动检测', 'Detect automatically') }}</option>
                <option value="zh">{{ t('普通话', 'Mandarin') }}</option>
                <option value="en">{{ t('英语', 'English') }}</option>
              </select></label
            >
            <label class="row s-checkbox"
              ><input type="checkbox" v-model="d.strong" />{{
                t('提高轻声检测灵敏度', 'Increase sensitivity to quiet speech')
              }}</label
            >
            <p v-if="track && !track.decodable" class="error">
              {{ t('当前浏览器无法解码这条音轨。', 'This browser cannot decode the selected track.') }}
            </p>
            <p class="hint" v-else>
              {{
                t(
                  '按停顿分段。单次最多 30 分钟，请校对数字、人名和专有名词。',
                  'Split on pauses. Up to 30 min per run. Check numbers, names and technical terms.',
                )
              }}
            </p>
            <p class="error" v-if="o.end - o.start > 1800.001">
              {{ t('请在左侧选择 30 分钟以内的片段。', 'Choose a range of 30 minutes or less.') }}
            </p>
            <button class="primary" data-testid="run" @click="start" :disabled="!canRun">
              <Subtitles />{{
                d.cues.length
                  ? t('重新识别选区', 'Transcribe range again')
                  : t('开始转写', 'Transcribe')
              }}
            </button>
          </fieldset>
        </div>
        <PackPanel id="asr" />
      </aside>
    </div>
    <article ref="review" class="card s-panel stack review" v-if="d.cues.length || empty">
      <div class="row spread wrap">
        <h2>{{ t('校对字幕', 'Review transcript') }} · {{ d.cues.length }}</h2>
        <button
          class="link"
          :disabled="busy || !reviewed"
          @click="open('tts', [textInput(reviewed, fileStem(file.name))])"
        >
          <Speech />{{ t('朗读校对稿', 'Read corrected text') }}<ArrowRight />
        </button>
      </div>
      <p class="s-warning" v-if="d.cueTrack && o.track !== d.cueTrack">
        {{ t('当前字幕与回听仍使用音轨', 'Current cues and playback still use track') }} #{{
          d.cueTrack
        }}
      </p>
      <p v-if="empty" class="s-warning" role="status">
        {{
          t(
            '选区内未检测到清晰人声。可提高灵敏度、调整范围或手动添写。',
            'No clear speech detected. Try higher sensitivity, change the range or enter text.',
          )
        }}
      </p>
      <fieldset class="stack" :disabled="busy">
        <div
          class="s-cue"
          v-for="(cue, i) in d.cues"
          :key="i"
          :class="{ caution: /\d/.test(cue.text) }"
        >
          <div class="cue-head">
            <button class="link" @click="listen(cue)" :title="t('回听', 'Replay')">
              <Headphones />{{ timestamp(cue.start) }}
            </button>
            <label class="field"
              >{{ t('起点（秒）', 'Start (s)')
              }}<input
                type="number"
                min="0"
                :max="duration / 1000"
                step="0.001"
                :value="cue.start / 1000"
                @change="update(cue, 'start', $event)"
            /></label>
            <label class="field"
              >{{ t('终点（秒）', 'End (s)')
              }}<input
                type="number"
                min="0"
                :max="duration / 1000"
                step="0.001"
                :value="cue.end / 1000"
                @change="update(cue, 'end', $event)"
            /></label>
          </div>
          <div class="field">
            <textarea
              :aria-label="t('第 ' + (i + 1) + ' 段', 'Segment ' + (i + 1))"
              v-model="cue.text"
            />
          </div>
          <div class="row wrap s-actions">
            <button class="text-button" @click="splitCue(i)" :disabled="cue.text.trim().length < 2">
              <Scissors />{{ t('拆分', 'Split') }}
            </button>
            <button class="text-button" v-if="i < d.cues.length - 1" @click="combine(i)">
              <Merge />{{ t('合并下句', 'Merge next') }}
            </button>
            <button
              class="text-button error"
              @click="
                () => {
                  d.cues.splice(i, 1)
                  if (!d.cues.length) empty = true
                }
              "
            >
              <Trash2 />{{ t('删除', 'Delete') }}
            </button>
          </div>
        </div>
        <div class="row spread wrap">
          <button class="link" @click="insert" :disabled="(d.cues.at(-1)?.end ?? 0) >= duration">
            <Plus />{{ t('新增一段', 'Add segment') }}
          </button>
          <small class="muted">{{
            t(
              '橙色标记含数字的句子，请核对时间、金额和编号。',
              'Orange marks numbers. Check dates, amounts and IDs.',
            )
          }}</small>
        </div>
        <p v-if="d.cues.length && !valid" class="error" role="alert">
          {{ t('请修正空行、越界或重叠的时间段。', 'Fix empty, overlapping or out-of-range cues.') }}
        </p>
        <div class="row wrap spread s-export" v-if="d.cues.length">
          <label class="row s-checkbox"
            ><input type="checkbox" v-model="times" /> {{ t('TXT 附带时间', 'TXT timestamps') }}</label
          >
          <label v-if="d.origin" class="row s-checkbox"
            ><input type="checkbox" v-model="zero" />
            {{ t('选区从零计时', 'Use selection start as zero') }}</label
          >
          <div class="row wrap s-actions">
            <button
              v-for="fmt in ['txt', 'srt', 'vtt'] as const"
              :key="fmt"
              :class="fmt === 'txt' ? 'primary' : 'secondary'"
              :disabled="fmt === 'txt' && !times ? !reviewed : !valid"
              @click="save(fmt)"
              :data-testid="'save-' + fmt"
            >
              <Download />{{ fmt.toUpperCase() }}
            </button>
          </div>
        </div>
      </fieldset>
    </article>
    <Modal v-if="replace" :title="t('重新转写？', 'Transcribe again?')" @close="replace = false">
      <p>
        {{
          t(
            '成功识别后会替换当前全部字幕，请先导出需要保留的校对稿。',
            'A successful run replaces all current cues. Save your edits first.',
          )
        }}
      </p>
      <div class="row s-confirm">
        <button class="secondary" @click="replace = false">{{ t('取消', 'Cancel') }}</button><button
          class="primary"
          @click="process"
        >
          {{ t('重新转写', 'Replace transcript') }}
        </button>
      </div>
    </Modal>
    <Modal v-if="split" :title="t('拆分字幕', 'Split cue')" @close="split = undefined">
      <div class="stack">
        <label class="field"
          >{{ t('在分句处换行', 'Break the line at the split point') }}<textarea v-model="split.text" />
        </label>
        <label class="field"
          >{{ t('分界时间（秒，初始值可调整）', 'Split time in seconds (adjust as needed)')
          }}<input type="number" step="0.001" v-model.number="split.ms"
        /></label>
        <button
          class="primary"
          @click="confirmSplit"
          :disabled="
            !/^.+\n.+/s.test(split.text) ||
            split.ms * 1000 <= d.cues[split.index].start ||
            split.ms * 1000 >= d.cues[split.index].end
          "
        >
          {{ t('确认拆分', 'Split cue') }}
        </button>
      </div>
    </Modal>
  </div>
</template>
