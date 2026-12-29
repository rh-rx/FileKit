<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import {
  Search,
  Star,
  Image as ImageIcon,
  Folder,
  Type,
  FileText,
  LayoutGrid,
  X,
  ArrowUpRight,
  ArrowRight,
  SearchX,
  ContactRound,
  Film,
  AudioLines,
} from '@lucide/vue'
import { searchTools, videoEnabled, type Category, type ToolId } from '../core/catalog'
import { t, tr, star, favorites } from '../state'
import FilePicker from './FilePicker.vue'
import ToolIcon from './ToolIcon.vue'
import art from '../assets/folder.svg'

const props = defineProps<{ saved: boolean }>()
const emit = defineEmits<{ select: [File[]]; open: [ToolId]; home: [] }>()
const filter = ref<Category>('all')
const query = ref('')
const search = ref<HTMLInputElement>()
const mac = /Mac|iPhone|iPad/.test(navigator.platform)
const categories = [
  ['all', LayoutGrid, ['全部工具', 'All tools']],
  ['image', ImageIcon, ['图片', 'Images']],
  ['video', Film, ['视频', 'Video']],
  ['audio', AudioLines, ['音频', 'Audio']],
  ['pdf', FileText, ['PDF', 'PDF']],
  ['file', Folder, ['文件', 'Files']],
  ['text', Type, ['文本', 'Text']],
] as const
const displayedCategories = categories.filter(
  ([id]) => videoEnabled || (id !== 'video' && id !== 'audio'),
)
const visible = computed(() =>
  searchTools(query.value).filter((tool) => {
    if (props.saved && !favorites.value.includes(tool.id)) return false
    if (
      filter.value !== 'all' &&
      tool.cat !== filter.value &&
      !(filter.value === 'image' && tool.id === 'imgpdf') &&
      !(filter.value === 'audio' && tool.id === 'extract')
    )
      return false
    return true
  }),
)
function reset() {
  filter.value = 'all'
  query.value = ''
}
watch(() => props.saved, reset)
defineExpose({
  focusSearch: async () => {
    await nextTick()
    search.value?.focus()
    search.value?.select()
  },
  reset,
})
</script>
<template>
  <section v-if="!saved" class="hero">
    <div class="hero-copy">
      <h1>{{ t('拖入文件，开始处理', 'Drop files to get started') }}</h1>
      <p>
        {{
          t('自动识别文件类型，为你推荐合适的工具', 'FileKit suggests the right tools for your files.')
        }}
        <button
          v-if="videoEnabled"
          class="s-new"
          :aria-pressed="query === 'v1.3'"
          @click="
            () => {
              filter = 'all'
              query = query === 'v1.3' ? '' : 'v1.3'
            }
          "
        >
          {{
            query === 'v1.3'
              ? t('显示全部工具', 'Show all tools')
              : t('v1.3 新增 7 项', '7 new tools in v1.3')
          }}<ArrowRight />
        </button>
      </p>
      <div class="hero-actions row">
        <FilePicker @selected="emit('select', $event)" />
        <button class="photo-launch secondary" @click="emit('open', 'photo')">
          <ContactRound />{{ t('报名照助手', 'Photo assistant') }}
        </button>
        <span class="paste-hint"
          >{{ t('或按', 'or press') }} <kbd>{{ mac ? '⌘' : 'Ctrl' }}</kbd><span>+</span><kbd>V</kbd>
          {{ t('粘贴', 'to paste') }}</span
        >
      </div>
    </div>
    <img :src="art" class="hero-art" alt="" draggable="false" />
  </section>
  <div v-else class="section-title">
    <h1>{{ t('我的收藏', 'Favorites') }}</h1>
    <p>{{ t('常用的工具会收藏在这里', 'Your favorite tools in one place') }}</p>
  </div>
  <div class="filters row spread">
    <div class="categories row" :aria-label="t('工具分类', 'Categories')">
      <button
        v-for="[id, icon, label] in displayedCategories"
        :key="id"
        :aria-pressed="filter === id"
        @click="filter = id"
      >
        <component :is="icon" />{{ tr(label) }}
      </button>
    </div>
    <div class="search row">
      <Search />
      <input
        ref="search"
        v-model="query"
        type="text"
        :placeholder="t('搜索工具...', 'Search tools...')"
        :aria-label="t('搜索工具', 'Search tools')"
        @keydown.esc="
          () => {
            query = ''
            search?.blur()
          }
        "
        @keydown.enter="visible.length && emit('open', visible[0].id)"
      />
      <button
        v-if="query"
        :aria-label="t('清空搜索', 'Clear search')"
        @click="
          () => {
            query = ''
            search?.focus()
          }
        "
      >
        <X />
      </button>
      <kbd v-else>{{ mac ? '⌘ K' : 'Ctrl K' }}</kbd>
    </div>
  </div>
  <div v-if="visible.length" class="tool-grid">
    <article v-for="tool in visible" :key="tool.id" class="card tool-card">
      <button class="tool-launch" @click="emit('open', tool.id)">
        <ToolIcon :id="tool.id" />
        <strong>{{ tr(tool.title) }}<ArrowUpRight /></strong>
        <span class="description">{{ tr(tool.desc) }}</span>
      </button>
      <button
        class="icon-button star"
        :class="{ selected: favorites.includes(tool.id) }"
        :aria-pressed="favorites.includes(tool.id)"
        :aria-label="
          (favorites.includes(tool.id) ? t('取消收藏', 'Unfavorite ') : t('收藏', 'Favorite ')) +
          tr(tool.title)
        "
        @click="star(tool.id)"
      >
        <Star />
      </button>
    </article>
  </div>
  <section v-else-if="saved && !favorites.length" class="empty card">
    <Star />
    <h2>{{ t('还没有收藏工具', 'No favorites yet') }}</h2>
    <p>{{ t('点击工具卡片上的星标即可收藏', 'Select the star on a tool to save it here.') }}</p>
    <button class="secondary" @click="emit('home')">{{ t('浏览工具', 'Browse tools') }}</button>
  </section>
  <section v-else class="empty card">
    <SearchX />
    <h2>{{ t('没有匹配的工具', 'No matching tools') }}</h2>
    <p>{{ t('请尝试其他关键词或筛选条件', 'Try a different search or category.') }}</p>
    <button class="secondary" @click="reset">{{ t('清空筛选', 'Clear filters') }}</button>
  </section>
</template>
