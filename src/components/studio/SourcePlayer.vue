<script setup lang="ts">
import { computed, nextTick, onMounted, onBeforeUnmount, ref, watch, shallowRef } from 'vue'
import { Headphones, Play, Square, AudioLines, ChevronRight } from '@lucide/vue'
import { busy, t, notify } from '../../state'
import { clockTime } from '../../core/video/model'
import { paintTimeline } from '../../core/video/media'
import { deviceLimits } from '../../core/video/engine'
import { runMedia } from '../../core/studio/engine'
import { inRange, outputName } from '../../core/studio/model'
import { fileUrl, useStudio } from './context'
const props = defineProps<{ range?: boolean; audio?: boolean }>()
const { d, run, open } = useStudio()
const meta = d.info!,
  o = d.config
const file = d.file!
const src = fileUrl(() => file)
const media = ref<HTMLMediaElement>()
const canvas = ref<HTMLCanvasElement>()
const linked = shallowRef<Blob>()
const audioUrl = fileUrl(() => linked.value)
const aux = ref<HTMLAudioElement>()
const stopAt = ref(0)
const failed = ref(false)
const now = ref(0)
const visible = ref(false)
const controller = new AbortController()
const track = computed(() => meta.audio.find((a) => a.number === o.track))
const ok = computed(() => inRange(o, meta.duration))
function mark(start: boolean) {
  const at = Math.min(meta.duration, Math.round(now.value * 1000) / 1000)
  if (start) o.start = at
  else o.end = at
}
function seek(seconds: number) {
  const el = media.value
  if (!el || !Number.isFinite(seconds)) return
  el.pause()
  stopAt.value = 0
  el.currentTime = Math.min(Math.max(0, seconds), meta.duration)
}
function update() {
  if (!media.value) return
  now.value = media.value.currentTime
  if (stopAt.value && now.value >= stopAt.value) {
    media.value.pause()
    stopAt.value = 0
  }
}
function stop() {
  media.value?.pause()
  aux.value?.pause()
  stopAt.value = 0
}
async function listen(start = o.start, end = o.end, trackNumber = o.track) {
  stop()
  if ((meta.audio.length > 1 && props.audio) || failed.value) {
    if (!meta.audio.some((a) => a.number === trackNumber)) return
    let blob: Blob | undefined
    await run('preview', async (signal, p) => {
      const result = await runMedia(
        {
          file,
          action: 'render',
          limits: deviceLimits(),
          config: {
            ...o,
            tool: 'extract',
            track: trackNumber,
            audioType: 'wav',
            start,
            end: Math.min(end, start + 30),
          },
        },
        signal,
        p,
      )
      blob = result.blob
    })
    if (!blob) return
    linked.value = blob
    await nextTick()
    aux.value?.play().catch(() => notify(t('请使用播放器试听', 'Use the audio controls to play.')))
  } else {
    seek(start)
    stopAt.value = end
    await media.value
      ?.play()
      .catch(() =>
        notify(t('无法播放原件，请尝试转换格式', 'Cannot play this file. Try converting it.')),
      )
  }
}
watch(
  () => o.track,
  () => {
    stop()
    linked.value = undefined
  },
)
watch(busy, (on) => {
  if (on) stop()
})
onMounted(async () => {
  if (!canvas.value || !meta.videos) return
  try {
    await paintTimeline(canvas.value, src.value, meta.duration, controller.signal)
    visible.value = true
  } catch {
    /* Browser preview is optional. */
  }
})
onBeforeUnmount(() => {
  controller.abort()
  stop()
})
defineExpose({ listen, stop, now })
</script>
<template>
  <div class="card s-panel stack source-player">
    <div class="row spread wrap">
      <h3>{{ t('原始文件', 'Source') }}</h3>
      <small class="muted"
        >{{ meta.container }} · {{ clockTime(meta.duration, 2)
        }}<template v-if="meta.videos">
          · {{ meta.width }} × {{ meta.height }} · {{ outputName(meta.codec) }}</template
        ></small
      >
    </div>
    <video
      v-if="meta.videos"
      ref="media"
      :src="src"
      controls
      playsinline
      preload="metadata"
      @timeupdate="update"
      @error="failed = true"
    />
    <template v-else>
      <div class="s-wave">
        <AudioLines />
        <div class="sound-bars">
          <i
            v-for="n in 68"
            :key="n"
            :style="{
              height: 15 + Math.abs(Math.cos(n * 0.4) * Math.sin(n * 1.54)) * 75 + '%',
              opacity: n / 68 < now / meta.duration ? 1 : 0.32,
            }"
          />
        </div>
      </div>
      <audio
        ref="media"
        :src="src"
        controls
        preload="metadata"
        @timeupdate="update"
        @error="failed = true"
      />
    </template>
    <p class="s-warning" v-if="failed">
      {{
        t(
          '浏览器无法直接预览原件，仍可尝试本机处理。',
          'Playback unavailable. Local processing may still work.',
        )
      }}
    </p>
    <template v-if="range">
      <div class="s-range" :class="{ painted: visible }">
        <canvas ref="canvas" v-if="meta.videos" width="1420" height="80" />
        <span
          :style="{
            left: Math.max(0, (o.start / meta.duration) * 100) + '%',
            right: Math.max(0, 100 - (o.end / meta.duration) * 100) + '%',
          }"
        />
        <input
          type="range"
          :min="0"
          :max="meta.duration"
          step="0.001"
          :value="now"
          :aria-label="t('定位时间', 'Seek')"
          @input="seek(+($event.target as HTMLInputElement).value)"
        />
      </div>
      <fieldset class="s-pair" :disabled="busy">
        <label class="field"
          >{{ t('开始时间（秒）', 'Start (s)')
          }}<input
            data-testid="start"
            type="number"
            step="any"
            min="0"
            :max="meta.duration"
            v-model.number="o.start"
            @change="seek(o.start)"
        /></label>
        <label class="field"
          >{{ t('结束时间（秒）', 'End (s)')
          }}<input
            data-testid="end"
            type="number"
            step="any"
            min="0"
            :max="meta.duration"
            v-model.number="o.end"
            @change="seek(o.end)"
        /></label>
        <button class="link" @click="mark(true)">{{ t('当前帧设为起点', 'Set current start') }}</button>
        <button class="link" @click="mark(false)">{{ t('当前帧设为终点', 'Set current end') }}</button>
      </fieldset>
      <div class="row spread wrap">
        <small :class="ok ? 'muted' : 'error'">{{
          ok
            ? t('选区', 'Selection') + ' ' + clockTime(o.end - o.start, 3)
            : t('请检查时间范围', 'Invalid time range')
        }}</small>
        <button v-if="stopAt" class="secondary" @click="stop"><Square />{{ t('停止', 'Stop') }}</button>
        <button v-else class="secondary" :disabled="busy || !ok || (audio && !track)" @click="listen()">
          <component :is="audio ? Headphones : Play" />{{
            audio ? t('试听所选音轨', 'Preview track') : t('预览选区', 'Preview range')
          }}
        </button>
      </div>
      <audio ref="aux" v-if="audioUrl" :src="audioUrl" controls />
      <p class="hint" v-if="audio && meta.audio.length > 1">
        {{
          t(
            '原件播放器使用默认音轨。所选音轨可单独试听前 30 秒。',
            'The player uses the default track. Preview up to 30 seconds of the selected track.',
          )
        }}
      </p>
    </template>
    <div v-else class="row spread wrap">
      <small class="muted"
        >{{ meta.fps.toFixed(2) }} fps · {{ meta.rotation }}° · {{ meta.audio.length }}
        {{ t('条音轨', 'audio tracks') }}</small
      >
      <button class="link" :disabled="busy" @click="open('trim', [file])">
        {{ t('先截取片段', 'Trim first') }}<ChevronRight />
      </button>
    </div>
  </div>
</template>
