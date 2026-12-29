<script setup lang="ts">
import { computed, ref, watch, shallowRef } from 'vue'
import { ChevronLeft, ChevronRight, RotateCcw, ScanLine } from '@lucide/vue'
import { cropArea } from '../core/images'
import { t, busy } from '../state'
import type { Photo, Crop } from '../core/flow'
const props = defineProps<{ url: string; photo: Photo; index: number; count: number }>()
const crop = defineModel<Crop>({ required: true })
defineEmits<{ select: [number] }>()
const source = shallowRef<HTMLImageElement>()
const canvas = ref<HTMLCanvasElement>()
const frame = computed(() => ({ ...props.photo, ...crop.value }))
const jpg = computed(() => (props.photo.format ?? 'jpeg') === 'jpeg')
watch(
  () => props.url,
  (url, _, onCleanup) => {
    source.value = undefined
    const image = new Image()
    image.onload = () => {
      source.value = image
    }
    image.src = url
    onCleanup(() => {
      image.onload = null
    })
  },
  { immediate: true },
)
watch([source, canvas, frame], () => {
  const node = canvas.value,
    img = source.value,
    p = frame.value
  if (!node || !img || !p.width || !p.height || p.width <= 0 || p.height <= 0) return
  const rect = cropArea(img.naturalWidth, img.naturalHeight, p)
  const scale = Math.min(640 / p.height, 640 / p.width)
  node.width = Math.max(1, Math.round(p.width * scale))
  node.height = Math.max(1, Math.round(p.height * scale))
  const ctx = node.getContext('2d')
  if (ctx) {
    if (jpg.value) {
      ctx.fillStyle = 'white'
      ctx.fillRect(0, 0, node.width, node.height)
    }
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, rect.x, rect.y, rect.width, rect.height, 0, 0, node.width, node.height)
  }
})
const sliders = [
  ['zoom', 100, 400, ['缩放', 'Zoom']],
  ['x', 0, 100, ['水平', 'Horizontal']],
  ['y', 0, 100, ['垂直', 'Vertical']],
] as const
let dragging: { x: number; y: number; crop: Crop } | undefined
function start(e: PointerEvent) {
  if (!canvas.value || busy.value) return
  canvas.value.setPointerCapture(e.pointerId)
  dragging = { x: e.clientX, y: e.clientY, crop: { ...crop.value } }
}
function drag(e: PointerEvent) {
  const img = source.value
  const node = canvas.value
  if (!dragging || !img || !node || busy.value || !node.hasPointerCapture(e.pointerId)) return
  const rect = cropArea(img.naturalWidth, img.naturalHeight, frame.value)
  const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(v)))
  const w = img.naturalWidth - rect.width,
    h = img.naturalHeight - rect.height
  if (w > 0.01)
    crop.value.x = clamp(
      dragging.crop.x - ((e.clientX - dragging.x) * rect.width * 100) / (node.clientWidth * w),
    )
  if (h > 0.01)
    crop.value.y = clamp(
      dragging.crop.y - ((e.clientY - dragging.y) * rect.height * 100) / (node.clientHeight * h),
    )
}
</script>
<template>
  <section v-if="source" class="card crop box">
    <div class="row spread wrap">
      <h3 class="row"><ScanLine />{{ t('取景预览', 'Crop preview') }}</h3>
      <div v-if="count > 1" class="row">
        <button
          class="icon-button"
          :disabled="index === 0"
          :aria-label="t('上一张', 'Previous photo')"
          @click="$emit('select', index - 1)"
        >
          <ChevronLeft />
        </button>
        <span class="hint">{{ index + 1 }} / {{ count }}</span>
        <button
          class="icon-button"
          :disabled="index + 1 === count"
          :aria-label="t('下一张', 'Next photo')"
          @click="$emit('select', index + 1)"
        >
          <ChevronRight />
        </button>
      </div>
      <span v-else class="hint">{{ t('拖动图片调整', 'Drag to position') }}</span>
    </div>
    <div class="framing">
      <div class="frame-preview">
        <canvas
          v-if="photo.width > 0 && photo.height > 0"
          ref="canvas"
          :aria-label="t('裁剪预览', 'Crop preview')"
          @pointerdown="start"
          @pointermove="drag"
          @lostpointercapture="dragging = undefined"
        ></canvas>
        <span>{{ photo.width }} × {{ photo.height }} px</span>
      </div>
      <fieldset :disabled="busy" class="crop-controls">
        <label v-for="[key, min, max, label] in sliders" :key="key" class="field">
          <span class="row spread"
            >{{ t(label[0], label[1]) }}<b>{{ crop[key] }}%</b></span
          >
          <input
            v-model.number="crop[key]"
            type="range"
            :min="min"
            :max="max"
            :aria-label="t(label[0], label[1])"
          />
        </label>
        <button class="text-button" @click="crop = { x: 50, y: 50, zoom: 100 }">
          <RotateCcw />{{ t('重置这一张', 'Reset this photo') }}
        </button>
      </fieldset>
    </div>
    <p class="hint">
      {{ jpg ? t('JPG 透明区域将填白。', 'JPG fills transparency with white. ') : ''
      }}{{
        t(
          '固定像素，超限时不自动缩小尺寸。',
          'Dimensions stay fixed even when the file exceeds the limit.',
        )
      }}
    </p>
  </section>
</template>
