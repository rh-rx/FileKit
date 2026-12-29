<script setup lang="ts">
import { ref, onBeforeUnmount } from 'vue'
import { Download, ChevronsLeftRight } from '@lucide/vue'
import { formatSize, download, type ResultFile } from '../core/files'
import { t } from '../state'
import Modal from './Modal.vue'
const props = defineProps<{ file: File; result: ResultFile; outside?: boolean }>()
defineEmits<{ close: [] }>()
const divider = ref(50)
const before = URL.createObjectURL(props.file)
const after = URL.createObjectURL(props.result.blob)
const original = ref('')
const dims = (e: Event) => {
  const img = e.target as HTMLImageElement
  original.value = img.naturalWidth + ' × ' + img.naturalHeight
}
onBeforeUnmount(() => {
  URL.revokeObjectURL(before)
  URL.revokeObjectURL(after)
})
</script>
<template>
  <Modal class="comparison" :title="t('处理前后对比', 'Before & after')" @close="$emit('close')">
    <div class="compare-info row spread">
      <div>
        <b>{{ t('原图', 'Before') }}</b>
        <p class="muted">{{ original }} · {{ formatSize(file.size) }}</p>
      </div>
      <div>
        <b>{{ t('处理后', 'After') }}</b>
        <p class="muted">
          {{ result.width }} × {{ result.height }} · {{ formatSize(result.blob.size) }}
        </p>
      </div>
    </div>
    <div class="compare-stage">
      <img :src="after" :alt="t('结果图片', 'Output')" />
      <img
        :src="before"
        :style="{ clipPath: 'inset(0 ' + (100 - divider) + '% 0 0)' }"
        :alt="t('原图', 'Original')"
        @load="dims"
      />
      <div class="divider" :style="{ left: divider + '%' }"><ChevronsLeftRight /></div>
      <input
        v-model.number="divider"
        type="range"
        min="0"
        max="100"
        :aria-label="t('拖动对比图片', 'Drag to compare')"
      />
    </div>
    <div class="row spread compare-footer">
      <span class="hint">{{ t('拖动滑块查看差异', 'Drag the slider to compare') }}</span>
      <button :class="outside ? 'secondary' : 'primary'" @click="download(result)">
        <Download />{{ outside ? t('仍下载原结果', 'Download anyway') : t('下载图片', 'Download') }}
      </button>
    </div>
  </Modal>
</template>
