import { reactive } from 'vue'
import asr from './asr.json'
import tts from './tts.json'
import ocr from './ocr.json'
import { gunzipSync } from 'fflate'

export const manifests = { asr, tts, ocr }
export type PackId = keyof typeof manifests
type Chunk = { sha: string; length: number }
const key = (id: PackId, part: Chunk) => id + ':' + part.sha
export const portable =
  typeof document !== 'undefined' && !!document.querySelector('[name=filekit-portable]')
export function embedded(id: PackId) {
  return typeof document !== 'undefined' && !!document.getElementById('filekit-' + id)
}
export const localData = (id: string, type: string) => {
  const src = document.getElementById('filekit-' + id)?.textContent
  if (!src) return
  const text = atob(src),
    data = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) data[i] = text.charCodeAt(i)
  return new Blob([data], { type })
}
const memory = new Map<string, Blob>()
const state = () => ({
  bytes: 0,
  ready: false,
  temporary: false,
  installing: false,
  progress: 0,
  error: '',
})
export const packState = reactive({ asr: state(), tts: state(), ocr: state() })
let database: Promise<IDBDatabase> | undefined
function open() {
  if (!database)
    database = new Promise((ok, fail) => {
      const req = indexedDB.open('FileKit-offline-resources', 1)
      req.onupgradeneeded = () => req.result.createObjectStore('parts')
      req.onsuccess = () => ok(req.result)
      req.onerror = () => fail(req.error)
      req.onblocked = () => fail(Error('storage'))
    })
  return database
}
async function transaction<T>(fn: (store: IDBObjectStore) => IDBRequest<T>, write = false) {
  const db = await open()
  return new Promise<T>((ok, fail) => {
    const tx = db.transaction('parts', write ? 'readwrite' : 'readonly')
    const req = fn(tx.objectStore('parts'))
    tx.oncomplete = () => ok(req.result)
    tx.onabort = tx.onerror = () => fail(tx.error)
  })
}
async function read(key: string): Promise<Blob | undefined> {
  return (
    memory.get(key) ??
    (await transaction<Blob | undefined>((store) => store.get(key)).catch(() => undefined))
  )
}
export async function refresh(id: PackId) {
  const s = packState[id],
    meta = manifests[id]
  if (embedded(id)) {
    s.ready = true
    s.bytes = meta.size
    return
  }
  const records: IDBValidKey[] = await transaction((store) => store.getAllKeys()).catch(() => [])
  const keys = new Set([...records, ...memory.keys()])
  s.bytes = meta.chunks.filter((c) => keys.has(key(id, c))).reduce((n, c) => n + c.length, 0)
  s.ready = s.bytes === meta.size
  s.temporary = meta.chunks.some((c) => memory.has(key(id, c)))
}
export async function removePack(id: PackId) {
  if (packState[id].installing || embedded(id)) return
  const records: IDBValidKey[] = await transaction((store) => store.getAllKeys()).catch(() => [])
  for (const k of [...records, ...memory.keys()]) {
    if (typeof k !== 'string' || !k.startsWith(id + ':')) continue
    memory.delete(k)
    if (records.includes(k)) await transaction((store) => store.delete(k), true)
  }
  Object.assign(packState[id], state())
  await refresh(id)
}
export async function authentic(blob: Blob, part: Chunk) {
  if (blob.size !== part.length) return false
  if (!globalThis.crypto?.subtle) throw Error('secure')
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))
  return Array.from(hash, (v) => v.toString(16).padStart(2, '0')).join('') === part.sha
}
async function getPart(id: PackId, chunk: Chunk) {
  const k = key(id, chunk)
  const blob = await read(k)
  if (blob && (await authentic(blob, chunk))) return blob
  if (blob) {
    memory.delete(k)
    await transaction((store) => store.delete(k), true).catch(() => {})
    await refresh(id)
  }
}
async function fetchPart(chunk: Chunk, signal: AbortSignal) {
  if (portable) throw Error('import')
  const url = new URL('./packs/' + chunk.sha + '.bin', document.baseURI)
  if (url.origin !== location.origin) throw Error('network')
  const controller = new AbortController()
  const abort = () => controller.abort()
  const timer = setTimeout(abort, 90000)
  signal.addEventListener('abort', abort, { once: true })
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      mode: 'same-origin',
      redirect: 'error',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    })
    if (!res.ok) throw Error('network')
    return await res.blob()
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', abort)
  }
}
const jobs = new Map<PackId, AbortController>()
export function cancelPack(id: PackId) {
  jobs.get(id)?.abort()
}
export async function install(id: PackId, file?: File) {
  const s = packState[id],
    meta = manifests[id]
  if (s.installing || embedded(id)) return
  const ctrl = new AbortController(),
    signal = ctrl.signal
  jobs.set(id, ctrl)
  Object.assign(s, { installing: true, error: '', progress: 0 })
  try {
    if (file && file.size !== meta.size) throw Error('integrity')
    let offset = 0
    for (const part of meta.chunks) {
      signal.throwIfAborted()
      const k = key(id, part)
      if (!(await getPart(id, part))) {
        signal.throwIfAborted()
        const blob = file ? file.slice(offset, offset + part.length) : await fetchPart(part, signal)
        if (!(await authentic(blob, part))) throw Error('integrity')
        signal.throwIfAborted()
        // Store only the validated bytes, never a file name or user-selected path.
        const copy = new Blob([await blob.arrayBuffer()])
        try {
          await transaction((store) => store.put(copy, k), true)
        } catch {
          memory.set(k, copy)
        }
      }
      offset += part.length
      s.progress = offset / meta.size
    }
  } catch (e) {
    s.error = signal.aborted ? 'canceled' : e instanceof Error ? e.message : 'network'
  } finally {
    await refresh(id)
    s.installing = false
    jobs.delete(id)
  }
}
export async function readPack(id: PackId, signal: AbortSignal) {
  const meta = manifests[id],
    list: Blob[] = []
  const inline = localData(id, 'application/octet-stream')
  let offset = 0
  for (const part of meta.chunks) {
    signal.throwIfAborted()
    const blob = inline?.slice(offset, offset + part.length) ?? (await getPart(id, part))
    if (!blob || (inline && !(await authentic(blob, part)))) throw Error('pack')
    list.push(blob)
    offset += part.length
  }
  const archive = new Blob(list)
  return {
    archive,
    async bytes(name: string) {
      signal.throwIfAborted()
      const spec = meta.parts.find((p) => p.key === name)
      if (!spec) throw Error('pack')
      let blob = archive.slice(spec.offset, spec.offset + spec.length)
      if (spec.gzip) {
        if (typeof DecompressionStream !== 'undefined')
          blob = await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).blob()
        else blob = new Blob([new Uint8Array(gunzipSync(new Uint8Array(await blob.arrayBuffer())))])
      }
      if (blob.size !== spec.size) throw Error('pack')
      signal.throwIfAborted()
      return blob.arrayBuffer()
    },
  }
}
