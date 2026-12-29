<script setup lang="ts">
import { computed, ref, onMounted, nextTick, watch } from 'vue'
import { Search, CornerDownLeft } from '@lucide/vue'
import { t, tr } from '../state'
import { drafts } from '../drafts'
import { searchTools, type ToolKey } from '../core/catalog'
import Modal from './Modal.vue'
import ToolIcon from './ToolIcon.vue'
defineProps<{ current?: ToolKey }>()
const emit = defineEmits<{ select: [ToolKey]; close: [] }>()
const query = ref('')
const index = ref(0)
const input = ref<HTMLInputElement>()
const options = ref<HTMLElement>()
const items = computed(() => searchTools(query.value))
watch(query, () => {
  index.value = 0
})
onMounted(() => nextTick(() => input.value?.focus()))
function move(delta: number) {
  const n = items.value.length
  if (!n) return
  index.value = (index.value + delta + n) % n
  options.value?.children[index.value]?.scrollIntoView({ block: 'nearest' })
}
function choose() {
  const item = items.value[index.value]
  if (item) emit('select', item.id)
}
</script>
<template>
  <Modal class="tool-search" :title="t('切换工具', 'Switch tools')" @close="$emit('close')">
    <label class="search row"
      ><Search />
      <input
        ref="input"
        v-model="query"
        autofocus
        type="text"
        :aria-label="t('搜索工具', 'Search tools')"
        :placeholder="t('搜索工具…', 'Search tools…')"
        @keydown.down.prevent="move(1)"
        @keydown.up.prevent="move(-1)"
        @keydown.enter.prevent="choose"
      />
      <kbd>Esc</kbd>
    </label>
    <div ref="options" class="switch-list">
      <button
        v-for="(item, i) in items"
        :key="item.id"
        :class="{ selected: i === index }"
        @click="emit('select', item.id)"
        @pointermove="index = i"
      >
        <ToolIcon :id="item.id" /><b>{{ tr(item.title) }}</b>
        <small v-if="item.id === current">{{ t('当前', 'Current') }}</small>
        <small v-else-if="drafts.some((d) => d.tool === item.id)">{{ t('有草稿', 'Draft') }}</small>
        <CornerDownLeft v-if="index === i" />
      </button>
      <p v-if="!items.length" class="muted">{{ t('没有匹配的工具', 'No matching tools') }}</p>
    </div>
    <p class="hint">
      {{
        t(
          '任务保留在此标签页，刷新或关闭后清空。',
          'Tasks stay in this tab until you close or reload it.',
        )
      }}
    </p>
  </Modal>
</template>
