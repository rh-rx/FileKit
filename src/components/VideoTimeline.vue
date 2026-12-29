<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { paintTimeline } from '../core/video/media'
import { clockTime, roundTime, type Span } from '../core/video/model'
import { t } from '../state'

const props = defineProps<{
  url: string
  duration: number
  at: number
  start: number
  end: number
  trim: boolean
  actual?: Span | null
  keys: number[]
  disabled: boolean
  thumbnails: boolean
}>()
const emit = defineEmits<{ seek: [number]; mark: [edge: 'start' | 'end', seconds: number] }>()
const canvas = ref<HTMLCanvasElement>(),
  rail = ref<HTMLDivElement>()
const abort = new AbortController()
const percent = (time: number) =>
  100 * Math.min(1, Math.max(0, Number(time) || 0) / props.duration) + '%'
const zoom = computed(() =>
  props.keys.filter((_, i) => i % Math.max(1, Math.ceil(props.keys.length / 60)) === 0),
)
const handle = ref<'start' | 'end' | 'seek'>()
function move(event: PointerEvent) {
  if (!rail.value || !handle.value || props.disabled) return
  const box = rail.value.getBoundingClientRect()
  const seconds = Math.min(
    props.duration,
    Math.max(0, ((event.clientX - box.left) * props.duration) / box.width),
  )
  const value = seconds === props.duration ? seconds : Math.min(props.duration, roundTime(seconds))
  if (handle.value === 'seek') emit('seek', value)
  else emit('mark', handle.value, value)
}
function drag(event: PointerEvent, kind: 'start' | 'end' | 'seek') {
  if (props.disabled || event.button !== 0) return
  handle.value = kind
  rail.value?.setPointerCapture(event.pointerId)
  if (kind === 'seek') move(event)
}
function nudge(event: KeyboardEvent, edge: 'start' | 'end') {
  const step = event.shiftKey ? 1 : 0.1
  const next =
    event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? props.duration
        : ['ArrowLeft', 'ArrowDown'].includes(event.key)
          ? props[edge] - step
          : ['ArrowRight', 'ArrowUp'].includes(event.key)
            ? props[edge] + step
            : undefined
  if (next === undefined) return
  event.preventDefault()
  emit('mark', edge, Math.max(0, Math.min(props.duration, roundTime(next))))
}
onMounted(() => {
  if (canvas.value && props.thumbnails)
    paintTimeline(canvas.value, props.url, props.duration, abort.signal).catch(() => {})
})
onBeforeUnmount(() => abort.abort())
</script>
<template>
  <div class="v-timeline" :class="{ locked: disabled }">
    <div class="v-times row spread" aria-hidden="true">
      <span v-for="i in [0, 1, 2, 3, 4]" :key="i">{{
        clockTime((i * duration) / 4, duration < 8 ? 1 : 0)
      }}</span>
    </div>
    <div
      class="v-rail"
      ref="rail"
      @pointerdown.prevent="drag($event, 'seek')"
      @pointermove="move"
      @lostpointercapture="handle = undefined"
      @pointercancel="handle = undefined"
      @pointerup="handle = undefined"
    >
      <div class="v-film">
        <canvas ref="canvas" aria-hidden="true"></canvas>
        <template v-if="trim">
          <div class="v-shade" :style="{ left: 0, width: percent(start) }"></div>
          <div class="v-shade" :style="{ right: 0, width: percent(duration - end) }"></div>
          <div
            class="v-effective"
            v-if="actual"
            :style="{ left: percent(actual.start), right: percent(duration - actual.end) }"
          ></div>
        </template>
        <div v-for="k in zoom" :key="k" class="v-key" :style="{ left: percent(k) }"></div>
      </div>
      <input
        class="v-scrub"
        type="range"
        min="0"
        :max="duration"
        step="0.001"
        :value="at"
        :disabled="disabled"
        :aria-label="t('视频时间轴', 'Video timeline')"
        :aria-valuetext="clockTime(at)"
        @input="emit('seek', Number(($event.target as HTMLInputElement).value))"
      />
      <div class="v-head" :style="{ left: percent(at) }"></div>
      <template v-if="trim">
        <button
          v-for="edge in ['start', 'end'] as const"
          :key="edge"
          class="v-handle"
          :class="edge"
          :disabled="disabled"
          role="slider"
          :aria-label="edge === 'start' ? t('拖动起点', 'Drag start') : t('拖动终点', 'Drag end')"
          :aria-valuemin="0"
          :aria-valuemax="duration"
          :aria-valuenow="Number(props[edge]) || 0"
          :aria-valuetext="clockTime(props[edge])"
          :style="{ left: percent(props[edge]) }"
          @keydown="nudge($event, edge)"
          @pointerdown.stop.prevent="drag($event, edge)"
        >
          <i></i>
        </button>
      </template>
    </div>
  </div>
</template>
