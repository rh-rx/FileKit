<script setup lang="ts">
import { computed, shallowRef, ref, onMounted, onBeforeUnmount, watch } from 'vue'
import { ArrowRight, ChevronDown, Files } from '@lucide/vue'
import { t, tr } from '../state'
import { isStudio, isVideoTool, maxFiles, minFiles, type ToolKey } from '../core/catalog'
import { formatSize } from '../core/files'
import { classifyAll, kinds, recommend, type Kind, type Selection } from '../core/recommend'
import ToolIcon from './ToolIcon.vue'
const props = defineProps<{ files: File[] }>()
const emit = defineEmits<{ choose: [id: ToolKey, files: File[], left: File[]]; discard: [] }>()
const all = shallowRef<Selection[]>([])
const group = ref<Kind | 'all'>('all')
const expand = ref(false)
const controller = new AbortController()
onBeforeUnmount(() => controller.abort())
onMounted(async () => {
  all.value = await classifyAll(props.files, controller.signal)
  if (groups.value.length > 1) group.value = groups.value[0].kind
})
const labels = {
  image: ['图片', 'Images'],
  video: ['视频', 'Video'],
  audio: ['音频', 'Audio'],
  pdf: ['PDF', 'PDF'],
  text: ['文本', 'Text'],
  other: ['其他', 'Other'],
} as const
const groups = computed(() =>
  kinds
    .map((kind) => ({ kind, count: all.value.filter((s) => s.kind === kind).length }))
    .filter((g) => g.count),
)
const chosen = computed(() => all.value.filter((s) => group.value === 'all' || s.kind === group.value))
const left = computed(() => all.value.filter((s) => !chosen.value.includes(s)).map((s) => s.raw))
const matches = computed(() => recommend(chosen.value))
const shown = computed(() => [...matches.value.primary, ...(expand.value ? matches.value.more : [])])
const inputs = (id: ToolKey) =>
  chosen.value.map((s) => (id === 'rename' || id === 'duplicates' ? s.raw : s.file))
function choose(id: ToolKey) {
  if (isVideoTool(id) || isStudio(id)) {
    const first = chosen.value[0]
    const remaining = all.value.filter((s) => s !== first).map((s) => s.raw)
    emit('choose', id, [first.file], remaining)
  } else emit('choose', id, inputs(id), left.value)
}
function explanation(id: ToolKey, large: boolean) {
  if (large) return t('每份最多 512 KB', 'Up to 512 KB per file')
  const n = minFiles(id) - chosen.value.length
  return n > 0
    ? t('还需添加 ' + n + ' 份', 'Add ' + n + ' more')
    : t('最多 ' + maxFiles(id) + ' 份', 'Up to ' + maxFiles(id) + ' files')
}
watch(group, () => {
  expand.value = false
})
</script>
<template>
  <div class="summary row">
    <Files /><strong class="cut">{{ files[0].name }}</strong
    ><span
      >{{
        files.length > 1
          ? t('等 ' + files.length + ' 个文件', ' + ' + (files.length - 1) + ' more')
          : ''
      }}
      · {{ formatSize(files.reduce((sum, file) => sum + file.size, 0)) }}</span
    >
  </div>
  <template v-if="all.length">
    <div v-if="groups.length > 1" class="chips group-choices">
      <button
        v-for="g in groups"
        :key="g.kind"
        :aria-pressed="group === g.kind"
        @click="group = g.kind"
      >
        {{ tr(labels[g.kind]) }} ({{ g.count }})
      </button>
      <button :aria-pressed="group === 'all'" @click="group = 'all'">
        {{ t('全部', 'All') }} ({{ files.length }})
      </button>
    </div>
    <p class="muted suggestion-copy">
      {{
        left.length
          ? t(
              '另外 ' + left.length + ' 份文件会保留在本页，随时可继续处理。',
              left.length + ' other files will stay in this tab for later.',
            )
          : t('推荐操作', 'Recommended actions')
      }}
    </p>
    <p class="hint" v-if="chosen.length > 1 && chosen.every((s) => s.kind === 'video')">
      {{
        t(
          '视频每次处理一个，其余会放入待处理。',
          'Video tools open the first file and keep the others pending.',
        )
      }}
    </p>
    <div class="suggest-actions">
      <button
        v-for="{ item, enabled, large } in shown"
        :key="item.id"
        :disabled="!enabled"
        @click="choose(item.id)"
      >
        <ToolIcon :id="item.id" />
        <span
          ><b>{{
            item.id === 'photo' ? t('按要求处理', 'Meet photo requirements') : tr(item.title)
          }}</b>
          <small>{{ enabled ? tr(item.desc) : explanation(item.id, large) }}</small></span
        >
        <ArrowRight v-if="enabled" />
      </button>
    </div>
    <div class="row spread wrap more-actions">
      <button v-if="matches.more.length" class="link" :aria-expanded="expand" @click="expand = !expand">
        {{ expand ? t('收起', 'Show less') : t('更多工具', 'More tools') }}<ChevronDown />
      </button>
      <button class="text-button" @click="$emit('discard')">
        {{ t('移除本批文件', 'Discard batch') }}
      </button>
    </div>
  </template>
  <p v-else class="muted">{{ t('正在本地识别文件…', 'Identifying files locally…') }}</p>
</template>
