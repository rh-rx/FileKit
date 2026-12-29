import type { ImageFacts } from './inspection'
export type ResultFile = {
  name: string
  blob: Blob
  width?: number
  height?: number
  facts?: ImageFacts
  kept?: boolean
}
export const fileStem = (name: string) => name.replace(/(.+)\.[^.]+$/, '$1')
export function formatSize(bytes: number) {
  if (bytes < 1024) return bytes + ' B'
  const i = Math.min(3, Math.floor(Math.log(bytes) / Math.log(1024)))
  return Number((bytes / 1024 ** i).toFixed(2)) + ' ' + ['B', 'KB', 'MB', 'GB'][i]
}
export function safeName(input: string) {
  const value = input
    .normalize()
    .replace(/[\u0000-\u001F\u007F\\/:*?"<>|]/g, '_')
    .trim()
    .replace(/[ .]+$/, '')
  if (!value) return 'file'
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(value) || value === '__proto__') return '_' + value
  return value
}
export function uniqueName(name: string, used: Set<string>) {
  const clean = safeName(name),
    base = fileStem(clean),
    suffix = clean.slice(base.length)
  let n = 1,
    value = clean
  while (used.has(value.toLowerCase())) value = base + ' (' + ++n + ')' + suffix
  used.add(value.toLowerCase())
  return value
}
export interface RenamePattern {
  mode: 'series' | 'replace' | 'affix'
  prefix: string
  start: number
  pad: number
  suffix: string
  find: string
  replacement: string
}
export const newRename = (): RenamePattern => ({
  mode: 'series',
  prefix: 'File_',
  start: 1,
  pad: 3,
  suffix: '',
  find: '',
  replacement: '',
})
export function renamed(name: string, rule: RenamePattern, i: number) {
  const stem = fileStem(name),
    extension = name.slice(stem.length)
  let next = stem
  if (rule.mode === 'series')
    next = rule.prefix + String(rule.start + i).padStart(rule.pad, '0') + rule.suffix
  if (rule.mode === 'affix') next = rule.prefix + stem + rule.suffix
  if (rule.mode === 'replace' && rule.find) next = stem.split(rule.find).join(rule.replacement)
  return safeName(safeName(next) + extension)
}
export function renameAll(files: File[], rule: RenamePattern) {
  const used = new Set<string>()
  return files.map((file, index) => uniqueName(renamed(file.name, rule, index), used))
}
export function download({ blob, name }: ResultFile) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = safeName(name)
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
}

// Read every directory page. Chromium can return only 100 entries per call.
export async function collectDrop(data: DataTransfer, limit = 501): Promise<File[]> {
  const fallback = Array.from(data.files)
  const entries = Array.from(data.items || [])
    .filter((i) => i.kind === 'file')
    .map((i) => i.webkitGetAsEntry?.())
  if (!entries.length || entries.some((entry) => !entry)) return fallback
  const results: File[] = []
  async function visit(entry: FileSystemEntry) {
    if (results.length >= limit) return
    if (entry.isFile) {
      const file = await new Promise<File>((ok, err) => (entry as FileSystemFileEntry).file(ok, err))
      if (entry.fullPath.split('/').length > 2 && !file.webkitRelativePath)
        Object.defineProperty(file, 'webkitRelativePath', { value: entry.fullPath.slice(1) })
      results.push(file)
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader()
      while (results.length < limit) {
        const items = await new Promise<FileSystemEntry[]>((ok, err) => reader.readEntries(ok, err))
        if (!items.length) break
        for (const item of items) await visit(item)
      }
    }
  }
  for (const entry of entries) if (entry) await visit(entry)
  return results
}
