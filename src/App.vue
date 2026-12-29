<script setup lang="ts">
import { ref, shallowRef, computed, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import {
  LayoutGrid,
  Star,
  Workflow,
  History,
  Settings,
  Moon,
  Sun,
  ShieldCheck,
  UploadCloud,
  ArrowRight,
  Files,
  Search,
  Layers,
  CheckCircle2,
} from '@lucide/vue'
import logo from './assets/logo.svg?inline'
import { t, tr, notify, toast, dark, history, busy, offline } from './state'
import { tools, getTool, isVideoTool, videoEnabled, type ToolKey } from './core/catalog'
import { collectDrop } from './core/files'
import type { Flow } from './core/flow'
import Home from './components/Home.vue'
import Modal from './components/Modal.vue'
import SettingsPanel from './components/Settings.vue'
import ToolSearch from './components/ToolSearch.vue'
import Recommendations from './components/Recommendations.vue'
import DraftList from './components/DraftList.vue'
import { drafts, takeDraft, type Draft } from './drafts'
import { flows } from './state'
import Workspace from './components/Workspace.vue'
import Studio from './components/studio/Studio.vue'
import { isStudio } from './core/catalog'
import VideoWorkspace from './components/VideoWorkspace.vue'
import Flows from './components/Flows.vue'
import Records from './components/Records.vue'
import TextTool from './components/TextTool.vue'

const pages = [
  ['home', LayoutGrid, ['工具箱', 'Toolbox']],
  ['favorites', Star, ['我的收藏', 'Favorites']],
  ['flows', Workflow, ['工作流', 'Workflows']],
  ['records', History, ['任务记录', 'History']],
] as const
type Page = (typeof pages)[number][0]
type Route = ToolKey | Page
function path(): Route {
  const id = location.hash.replace(/^#\/?/, '')
  return id === 'flow' || tools.some((item) => item.id === id) || pages.some((p) => p[0] === id)
    ? (id as Route)
    : 'home'
}
const route = ref(path())
const tool = computed(() =>
  pages.some((p) => p[0] === route.value) ? undefined : (route.value as ToolKey),
)
const dialog = ref<'' | 'settings' | 'privacy' | 'suggestions' | 'search' | 'drafts'>('')
const pending = shallowRef<File[][]>([])
const selected = computed(() => pending.value[0] ?? [])
const waiting = computed(() => pending.value.reduce((sum, files) => sum + files.length, 0))
const restore = shallowRef<Draft>()
const instance = ref(0)
function consumed() {
  imported.value = []
  restore.value = undefined
  edit.value = undefined
}
const imported = shallowRef<File[]>([])
const edit = shallowRef<{ flow: Flow; index: number }>()
const home = ref<InstanceType<typeof Home>>()
const workspace = ref<{ add: (files: File[]) => void }>()
const drag = ref(false)
const back = ref<Page>(route.value === 'flow' ? 'flows' : 'home')
const title = computed(() =>
  tool.value
    ? tr(getTool(tool.value).title)
    : route.value === 'home'
      ? t('本地文件工具箱', 'Local file toolbox')
      : tr(pages.find((item) => item[0] === route.value)![2]),
)
watch(title, (value) => (document.title = 'FileKit · ' + value), { immediate: true })
function navigate(
  next: Route,
  files: File[] = [],
  workflow?: { flow: Flow; index: number },
  push = true,
  requested?: Draft,
) {
  if (busy.value) {
    notify(t('请先完成或取消当前任务', 'Finish or cancel the task first.'))
    if (!push) window.history.replaceState(null, '', '#/' + route.value)
    return
  }
  drag.value = false
  dialog.value = ''
  if (next === route.value && !files.length && !workflow && !requested) {
    home.value?.reset()
    return
  }
  if (isVideoTool(route.value) && isVideoTool(next) && !requested && !files.length) {
    if (push) window.history.pushState(null, '', '#/' + next)
    route.value = next
    return
  }
  instance.value++
  restore.value = undefined
  if (!files.length && !pages.some((page) => page[0] === next) && (!workflow || workflow.index >= 0)) {
    restore.value = takeDraft(
      next as ToolKey,
      workflow ? flows.value[workflow.index] : undefined,
      requested,
    )
  }
  back.value = next === 'flow' ? 'flows' : route.value === 'favorites' ? 'favorites' : 'home'
  edit.value = workflow
  imported.value = files
  if (next === route.value) home.value?.reset()
  else if (push) window.history.pushState(null, '', '#/' + next)
  route.value = next
  window.scrollTo({ top: 0 })
}
function pick(files: File[]) {
  if (!files.length || dialog.value || busy.value) return
  if (files.length > 500) {
    notify(t('每次最多导入 500 个文件，请分批处理', 'Select up to 500 files at a time.'))
    return
  }
  if (tool.value) {
    workspace.value?.add(files)
    return
  }
  pending.value = [files, ...pending.value]
  dialog.value = 'suggestions'
}
function useSuggestion(id: ToolKey, files: File[], left: File[]) {
  pending.value = [...(left.length ? [left] : []), ...pending.value.slice(1)]
  navigate(id, files)
}
function discardSelection() {
  pending.value = pending.value.slice(1)
  dialog.value = ''
}
function resumeDraft(draft: Draft) {
  navigate(draft.tool, [], undefined, true, draft)
}
function keyboard(e: KeyboardEvent) {
  if (
    (e.ctrlKey || e.metaKey) &&
    e.key.toLowerCase() === 'k' &&
    !document.querySelector('dialog[open]')
  ) {
    e.preventDefault()
    if (busy.value) return
    if (!home.value || route.value === 'favorites') dialog.value = 'search'
    else nextTick(() => home.value?.focusSearch())
  }
}
function onPaste(e: ClipboardEvent) {
  const data = e.clipboardData
  if (!data || busy.value || document.querySelector('dialog[open]')) return
  if (data.files.length) {
    e.preventDefault()
    pick(Array.from(data.files))
    return
  }
  if (
    route.value !== 'home' ||
    (e.target instanceof Element && e.target.closest('input,textarea,[contenteditable]'))
  )
    return
  const text = data.getData('text/plain')
  if (!text) return
  e.preventDefault()
  const file = new File([text], t('粘贴的文本.txt', 'Clipboard.txt'), { type: 'text/plain' })
  if (file.size > 512 * 1024) {
    notify(
      t('粘贴的文本超过 512 KB，请分段处理', 'Clipboard text exceeds 512 KB. Paste a smaller section.'),
    )
    return
  }
  pick([file])
}
function dragOver(e: DragEvent) {
  if (!e.dataTransfer?.types.includes('Files')) return
  e.preventDefault()
  if (!busy.value && !document.querySelector('dialog[open]')) drag.value = true
}
function leave(e: DragEvent) {
  if (!e.relatedTarget) drag.value = false
}
async function drop(e: DragEvent) {
  drag.value = false
  if (!e.dataTransfer?.types.includes('Files')) return
  e.preventDefault()
  if (busy.value || document.querySelector('dialog[open]')) return
  try {
    const files = await collectDrop(e.dataTransfer)
    if (!files.length) notify(t('此文件夹为空', 'This folder is empty.'))
    else pick(files)
  } catch {
    notify(t('读取失败，请尝试使用文件选择器', 'Could not read the drop. Try the file picker.'))
  }
}
const fromHash = () => navigate(path(), [], undefined, false)
onMounted(() => {
  window.addEventListener('hashchange', fromHash)
  window.addEventListener('keydown', keyboard)
  window.addEventListener('paste', onPaste)
  window.addEventListener('dragover', dragOver)
  window.addEventListener('dragleave', leave)
  window.addEventListener('drop', drop)
})
onBeforeUnmount(() => {
  window.removeEventListener('hashchange', fromHash)
  window.removeEventListener('keydown', keyboard)
  window.removeEventListener('paste', onPaste)
  window.removeEventListener('dragover', dragOver)
  window.removeEventListener('dragleave', leave)
  window.removeEventListener('drop', drop)
})
</script>
<template>
  <header class="topbar">
    <div class="frame row">
      <button class="brand" aria-label="FileKit" @click="navigate('home')">
        <img :src="logo" alt="" />FileKit
      </button>
      <nav>
        <button
          v-for="[page, icon, label] in pages"
          :key="page"
          :aria-current="(tool ? back : route) === page ? 'page' : undefined"
          @click="navigate(page)"
        >
          <component :is="icon" />{{ tr(label) }}
          <span v-if="page === 'records' && history.length" class="counter">{{ history.length }}</span>
        </button>
      </nav>
      <div class="utilities row">
        <button
          v-if="!home"
          class="icon-button quick-search"
          :disabled="busy"
          :aria-label="t('切换工具', 'Switch tools')"
          title="Ctrl + K"
          @click="dialog = 'search'"
        >
          <Search />
        </button>
        <button
          class="local"
          :aria-label="t('本地处理说明', 'Local processing details')"
          @click="dialog = 'privacy'"
        >
          <ShieldCheck /><span>{{ t('本地处理', 'On device') }}</span>
        </button>
        <i></i>
        <button
          class="icon-button"
          :title="dark ? t('切换浅色', 'Light mode') : t('切换深色', 'Dark mode')"
          :aria-label="dark ? t('切换浅色', 'Light mode') : t('切换深色', 'Dark mode')"
          @click="dark = !dark"
        >
          <Sun v-if="dark" /><Moon v-else />
        </button>
        <button
          class="icon-button"
          :title="t('设置', 'Settings')"
          :aria-label="t('设置', 'Settings')"
          @click="dialog = 'settings'"
        >
          <Settings />
        </button>
      </div>
    </div>
  </header>
  <main class="frame">
    <div v-if="waiting || (!tool && drafts.length)" class="row session-strip spread wrap">
      <button v-if="waiting" class="link" :disabled="busy" @click="dialog = 'suggestions'">
        <Files />{{ t('还有 ' + waiting + ' 份文件待处理', waiting + ' pending files') }}<ArrowRight />
      </button>
      <div class="row draft-actions wrap" v-if="!tool && drafts.length">
        <button class="link" :disabled="busy" @click="resumeDraft(drafts[0])">
          <History />{{ t('继续上次任务', 'Resume') }} · {{ tr(getTool(drafts[0].tool).title)
          }}<ArrowRight />
        </button>
        <button class="text-button" @click="dialog = 'drafts'">
          <Layers />{{ t('草稿', 'Drafts') }} ({{ drafts.length }})
        </button>
      </div>
    </div>
    <Home
      v-if="route === 'home' || route === 'favorites'"
      ref="home"
      :saved="route === 'favorites'"
      @select="pick"
      @open="navigate($event)"
      @home="navigate('home')"
    />
    <Flows v-else-if="route === 'flows'" @open="(flow) => navigate('flow', [], flow)" />
    <Records v-else-if="route === 'records'" @open="navigate($event)" />
    <TextTool
      v-else-if="route === 'clean' || route === 'diff'"
      ref="workspace"
      :key="instance"
      :tool="route"
      :files="imported"
      :draft="restore?.kind === 'text' ? restore : undefined"
      @accepted="consumed"
      @back="navigate(back)"
    />
    <VideoWorkspace
      v-else-if="isVideoTool(tool)"
      ref="workspace"
      :key="instance"
      :tool="tool"
      :draft="restore?.kind === 'video' ? restore : undefined"
      :files="imported"
      @accepted="consumed"
      @pending="
        (files) => {
          pending = [files, ...pending]
        }
      "
      @open="(id, files) => navigate(id, files)"
      @back="navigate(back)"
    />
    <Studio
      v-else-if="isStudio(tool)"
      ref="workspace"
      :key="instance"
      :tool="tool"
      :files="imported"
      :draft="restore?.kind === 'studio' ? restore : undefined"
      @accepted="consumed"
      @pending="
        (files) => {
          pending = [files, ...pending]
        }
      "
      @open="(id, files) => navigate(id, files)"
      @back="navigate(back)"
    />
    <Workspace
      v-else-if="tool"
      ref="workspace"
      :key="instance"
      :tool="tool"
      :draft="restore?.kind === 'files' ? restore : undefined"
      @accepted="consumed"
      :files="imported"
      :edit="edit"
      @pending="
        (files) => {
          pending = [files, ...pending]
        }
      "
      @back="navigate(back)"
    />
  </main>
  <footer class="frame row spread">
    <span
      >FileKit <span class="version">v1.3.0</span>
      <span class="hint" v-if="!videoEnabled">{{
        t('轻量版 · 全部工具请用 FileKit-Video.html', 'Lite · For all tools, open FileKit-Video.html')
      }}</span></span
    ><button @click="dialog = 'privacy'">
      <CheckCircle2 v-if="offline" /><ShieldCheck v-else />{{
        offline
          ? t('基础工具离线可用', 'Base tools available offline')
          : t('文件仅在本地处理', 'Files stay on your device')
      }}
    </button>
  </footer>
  <Modal
    v-if="dialog === 'settings' || dialog === 'privacy'"
    :title="dialog === 'settings' ? t('设置', 'Settings') : t('本地处理', 'On-device processing')"
    @close="dialog = ''"
  >
    <SettingsPanel :privacy="dialog === 'privacy'" />
  </Modal>
  <Modal
    v-if="dialog === 'suggestions' && selected.length"
    :title="t('选择处理工具', 'Choose a tool')"
    class="suggestions"
    @close="dialog = ''"
  >
    <Recommendations :files="selected" @choose="useSuggestion" @discard="discardSelection" />
  </Modal>
  <ToolSearch
    v-if="dialog === 'search'"
    :current="tool"
    @close="dialog = ''"
    @select="navigate($event)"
  />
  <DraftList v-if="dialog === 'drafts'" @close="dialog = ''" @resume="resumeDraft" />
  <div v-if="drag" class="drop-overlay">
    <UploadCloud /><b>{{ t('松开以添加文件', 'Drop to add files') }}</b>
  </div>
  <Transition name="toast"
    ><div v-if="toast" role="status" class="toast">{{ toast }}</div></Transition
  >
</template>
