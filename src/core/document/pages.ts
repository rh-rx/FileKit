import { parsePages } from '../pdf'
export type ScanMode = 'auto' | 'scan' | 'columns' | 'text'
export type ScanLanguage = 'both' | 'chi_sim' | 'eng'
export type ScanConfig = {
  range: string
  mode: ScanMode
  language: ScanLanguage
  rotation: number
  deskew: boolean
  crop?: { left: number; top: number; width: number; height: number }
}
export type PageNote = {
  n: number
  source: 'layer' | 'ocr' | 'mixed' | 'error'
  text: string
  score?: number
  low: string[]
  preview?: Blob
  table: boolean
  rotation: number
}
export function pageNumbers(range: string, count: number) {
  const numbers = range.trim()
    ? parsePages(range, count).map((i) => i + 1)
    : Array.from({ length: Math.min(count, 101) }, (_, i) => i + 1)
  const selected = Array.from(new Set(numbers))
  if (!selected.length || selected.length > 100) throw Error('pages')
  return selected
}
export function cleanOcr(text: string) {
  return text
    .replace(/\r/g, '')
    .replace(/(\p{Script=Han}) +(?=[\p{Script=Han}。，、！？：；])/gu, '$1')
    .replace(/([，。！？、]) +(?=\p{Script=Han})/gu, '$1')
    .replace(/[ \t]+\n/g, '\n')
    .trim()
}
export function validLayer(text: string) {
  const chars = text.replace(/\s+/g, '')
  if (!/[\p{L}\p{N}]/u.test(chars)) return false
  const corrupted = chars.match(/[\u0000-\u001f\ufffd\ue000-\uf8ff]/g)?.length ?? 0
  return corrupted / Math.max(1, chars.length) < 0.05
}
export function grid(text: string) {
  const rows = text
    .split(/\r?\n/)
    .filter((row) => row.trim())
    .map((row) => row.split(/\t|\s*[|｜]\s*| {3,}/).map((cell) => cell.trim()))
  return rows.length &&
    rows[0].length >= 2 &&
    rows[0].length <= 20 &&
    rows.every((row) => row.length === rows[0].length)
    ? rows
    : null
}
export function editableText(notes: PageNote[]) {
  return notes
    .map((p) => p.text.trim())
    .filter(Boolean)
    .join('\n\n')
}
export function compareLine(a: string, b: string) {
  const key = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase()
  return !!key(a) && key(a) === key(b)
}
export type Line = { x: number; y: number; width: number; height: number; text: string; score?: number }
export function mergeLines(native: Line[], scans: Line[], columns = false) {
  const extra = scans.filter(
    (b) =>
      !native.some(
        (a) =>
          Math.abs(a.y - b.y) <= Math.max(a.height, b.height) * 0.85 &&
          (compareLine(a.text, b.text) ||
            Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) >
              Math.min(a.width, b.width) * 0.65),
      ),
  )
  if (!native.length && columns) return extra
  return [...native, ...extra].sort((a, b) =>
    Math.abs(a.y - b.y) < Math.min(a.height, b.height) * 0.45 ? a.x - b.x : a.y - b.y,
  )
}
