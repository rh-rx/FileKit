import { computed, ref, shallowRef, watch, type Ref } from 'vue'
import type { Phrase, ToolId, ToolKey } from './core/catalog'
import { tools } from './core/catalog'
import type { ResultFile } from './core/files'
import { defaultFlows, parseFlow, type Flow, type Photo } from './core/flow'

export const toast = ref('')
let timer = 0
export function notify(message: string) {
  toast.value = message
  clearTimeout(timer)
  timer = window.setTimeout(() => (toast.value = ''), 3400)
}

function stored<T>(key: string, init: T, validate: (v: unknown) => T) {
  const name = 'filekit.v1.' + key
  const state = ref(init) as Ref<T>
  try {
    const saved = localStorage.getItem(name)
    if (saved !== null) state.value = validate(JSON.parse(saved))
  } catch {
    /* Storage may be disabled. Use in-memory defaults. */
  }
  watch(
    state,
    (value) => {
      try {
        localStorage.setItem(name, JSON.stringify(value))
      } catch {
        notify(t('浏览器存储不可用，设置仅本次有效', 'Storage is unavailable. Changes are temporary.'))
      }
    },
    { deep: true },
  )
  return state
}
export const locale = stored<'zh' | 'en'>('locale', 'zh', (v) => (v === 'en' ? 'en' : 'zh'))
export const dark = stored('dark', false, (v) => v === true)
export const favorites = stored<ToolId[]>('stars', [], (v) =>
  Array.isArray(v) ? tools.filter((item) => v.includes(item.id)).map((t) => t.id) : [],
)
export const flows = stored<Flow[]>('flows', defaultFlows(), (v) =>
  Array.isArray(v) ? v.slice(0, 60).map(parseFlow) : defaultFlows(),
)
export const templates = stored<{ name: string; value: Photo }[]>('photo-presets', [], (raw) => {
  if (!Array.isArray(raw)) return []
  return raw.slice(0, 30).flatMap((item) => {
    try {
      const flow = parseFlow({ name: item.name, steps: [{ kind: 'photo', value: item.value }] })
      const step = flow.steps[0]
      return step.kind === 'photo' ? [{ name: flow.name, value: step.value }] : []
    } catch {
      return []
    }
  })
})
export const lang = computed(() => (locale.value === 'zh' ? 0 : 1))
export const tr = (phrase: Phrase) => phrase[lang.value]
export const t = (zh: string, en: string) => (lang.value === 0 ? zh : en)
export function displayFlowName(name: string) {
  if (name === '报名照片') return t(name, 'Application photo')
  if (name === '网页配图') return t(name, 'Web images')
  return name
}
export function star(id: ToolId) {
  const selected = favorites.value.includes(id)
  favorites.value = selected ? favorites.value.filter((item) => item !== id) : [...favorites.value, id]
  notify(
    selected ? t('已移出收藏', 'Removed from favorites') : t('已添加到我的收藏', 'Added to favorites'),
  )
}
export interface Task {
  id: number
  tool: ToolKey
  total: number
  count: number
  errors: number
  rejected?: number
  results: ResultFile[]
  label?: string
}
export const history = shallowRef<Task[]>([])
export function recordTask(task: Omit<Task, 'id'>) {
  let used = 0
  history.value = [{ ...task, id: Date.now() }, ...history.value].slice(0, 30).map((entry, i) => {
    used += entry.results.reduce((n, r) => n + r.blob.size, 0)
    return i === 0 || used < 200 * 1024 ** 2 ? entry : { ...entry, results: [] }
  })
}
export const busy = ref(false)
export const offline = ref(
  location.protocol === 'file:' || !!document.querySelector('meta[name=filekit-portable]'),
)
export function initSettings() {
  watch(dark, (enabled) => document.documentElement.classList.toggle('dark', enabled), {
    immediate: true,
  })
  watch(locale, (l) => (document.documentElement.lang = l === 'zh' ? 'zh-CN' : 'en'), {
    immediate: true,
  })
  window.addEventListener('beforeunload', (event) => {
    if (busy.value) {
      event.preventDefault()
      event.returnValue = true
    }
  })
  if (import.meta.env.PROD && 'serviceWorker' in navigator && !offline.value) {
    // A previously installed worker can be ready while the new build is still downloading.
    const confirmCurrentAssets = async () => {
      try {
        const entry = document.querySelector<HTMLScriptElement>('script[type="module"][src]')
        const resources = ['video', 'sample', 'studio', 'scan', 'speech'].map(
          (key) => document.querySelector<HTMLMetaElement>('meta[name=filekit-' + key + ']')?.content,
        )
        const paths = [entry?.src, ...resources]
        offline.value = (
          await Promise.all(
            paths.map(
              async (path) => !!path && !!(await caches.match(new URL(path, document.baseURI))),
            ),
          )
        ).every(Boolean)
      } catch {
        offline.value = false
      }
    }
    navigator.serviceWorker.addEventListener('controllerchange', confirmCurrentAssets)
    navigator.serviceWorker
      .register('./sw.js', { scope: './', updateViaCache: 'none' })
      .then(() => navigator.serviceWorker.ready)
      .then(confirmCurrentAssets)
      .catch(() => {
        /* Local file mode is always available. */
      })
  }
}
