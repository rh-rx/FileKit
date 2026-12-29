import type { Format, Flow, Step, Compression, Photo } from './flow'

export type PictureFormat = Format | 'bmp' | 'avif' | 'unknown'
export type Metadata = 'detected' | 'clear' | 'unknown'
export interface Markers {
  format: PictureFormat
  metadata: Metadata
  exif: boolean
  gps: boolean
  alpha: boolean
}
export interface ImageFacts extends Markers {
  width: number
  height: number
  bytes: number
}
export interface Requirements {
  format?: Format
  width?: number
  height?: number
  maxBytes?: number
  removeMetadata?: boolean
}
export type Issue =
  'format' | 'dimensions' | 'bytes' | 'metadata' | 'unknown' | 'extension' | 'crop' | 'privacy'
export function formatName(value: PictureFormat) {
  return value === 'jpeg'
    ? 'JPG'
    : value === 'webp'
      ? 'WebP'
      : value === 'unknown'
        ? '?'
        : value.toUpperCase()
}
const chars = (b: Uint8Array, start: number, size: number) =>
  String.fromCharCode(...b.subarray(start, start + size))
export function sniff(data: Uint8Array): PictureFormat | 'pdf' {
  if (chars(data, 0, 5) === '%PDF-') return 'pdf'
  if (data[0] === 255 && data[1] === 216 && data[2] === 255) return 'jpeg'
  if (
    data[0] === 137 &&
    chars(data, 1, 3) === 'PNG' &&
    data[4] === 13 &&
    data[5] === 10 &&
    data[6] === 26 &&
    data[7] === 10
  )
    return 'png'
  if (chars(data, 0, 4) === 'RIFF' && chars(data, 8, 4) === 'WEBP') return 'webp'
  if (chars(data, 0, 2) === 'BM') return 'bmp'
  if (chars(data, 4, 4) === 'ftyp' && /avif|avis/.test(chars(data, 8, 32))) return 'avif'
  return 'unknown'
}

// Read only the GPS directory tag. Never decode, store, or display coordinates.
function hasGpsDirectory(bytes: Uint8Array) {
  const start = chars(bytes, 0, 4) === 'Exif' ? 6 : 0
  const endian = chars(bytes, start, 2)
  if (!['II', 'MM'].includes(endian) || bytes.length < start + 8) return false
  const view = new DataView(bytes.buffer, bytes.byteOffset + start, bytes.byteLength - start)
  const le = endian === 'II'
  if (view.getUint16(2, le) !== 42) return false
  const offset = view.getUint32(4, le)
  if (offset + 2 > view.byteLength) return false
  const count = view.getUint16(offset, le)
  for (let i = 0; i < count; i++) {
    const at = offset + 2 + i * 12
    if (at + 12 > view.byteLength) return false
    if (view.getUint16(at, le) === 0x8825 && view.getUint32(at + 8, le) > 0) return true
  }
  return false
}
export async function readMarkers(blob: Blob): Promise<Markers> {
  // Skip pixel payloads by offset, including PNG chunks larger than the read window.
  let start = 0
  let buffer = new Uint8Array(await blob.slice(0, 65536).arrayBuffer())
  async function read(at: number, n: number) {
    if (at < start || at + n > start + buffer.byteLength) {
      start = at
      buffer = new Uint8Array(await blob.slice(at, at + Math.max(65536, n)).arrayBuffer())
    }
    return buffer.subarray(at - start, at - start + n)
  }
  const type = sniff(buffer)
  const out: Markers = {
    format: type === 'pdf' ? 'unknown' : type,
    metadata: 'unknown',
    gps: false,
    exif: false,
    alpha: false,
  }
  function finish() {
    if (out.metadata !== 'detected') out.metadata = 'clear'
    return out
  }
  function markExif(bytes: Uint8Array) {
    out.exif = true
    out.metadata = 'detected'
    out.gps ||= hasGpsDirectory(bytes)
  }
  if (type === 'jpeg') {
    let offset = 2
    for (let i = 0; i < 2048 && offset < blob.size; i++) {
      const block = await read(offset, 4)
      if (block[0] !== 255) return out
      if (block[1] === 255) {
        offset++
        continue
      }
      if (block[1] === 218 || block[1] === 217) return finish()
      const length = block[2] * 256 + block[3]
      if (!Number.isInteger(length) || length < 2 || offset + 2 + length > blob.size) return out
      if (block[1] === 225) {
        const bytes = await read(offset + 4, length - 2)
        if (chars(bytes, 0, 4) === 'Exif') markExif(bytes)
        else out.metadata = 'detected'
      }
      if (block[1] === 237 || block[1] === 254) out.metadata = 'detected'
      offset += length + 2
    }
  }
  if (type === 'png' || type === 'webp') {
    const png = type === 'png'
    let offset = png ? 8 : 12
    for (let i = 0; i < 4096 && offset + 8 <= blob.size; i++) {
      const b = await read(offset, 8)
      const name = chars(b, png ? 4 : 0, 4)
      const length = new DataView(b.buffer, b.byteOffset, 8).getUint32(png ? 0 : 4, !png)
      const next = offset + 8 + length + (png ? 4 : length % 2)
      if (next > blob.size) return out
      if (name === 'eXIf' || name === 'EXIF') markExif(await read(offset + 8, Math.min(65536, length)))
      if (['tEXt', 'iTXt', 'zTXt', 'XMP '].includes(name)) out.metadata = 'detected'
      if (name === 'IHDR') out.alpha = [4, 6].includes((await read(offset + 8, 10))[9])
      if (name === 'tRNS' || name === 'ALPH') out.alpha = true
      if (name === 'VP8X') out.alpha = !!((await read(offset + 8, 1))[0] & 16)
      if (name === 'VP8L') out.alpha = !!((await read(offset + 8, 5))[4] & 16)
      offset = next
      if ((png && name === 'IEND') || (!png && offset === blob.size)) return finish()
    }
  }
  return out
}
export const limitOf = (v: Photo | Compression) => v.bytes ?? v.kb * 1024
export function criteria(flow: Flow): Requirements {
  const goal: Requirements = {}
  for (const step of flow.steps) {
    if (step.kind === 'photo') {
      const v = step.value
      goal.format = v.format ?? 'jpeg'
      goal.width = v.width
      goal.height = v.height
      goal.maxBytes = limitOf(v)
      if (v.strip) goal.removeMetadata = true
    }
    if (step.kind === 'compress') {
      if (step.value.mode === 'size') goal.maxBytes = limitOf(step.value)
      if (flow.steps.length === 1) goal.format = step.value.format
    }
    if (step.kind === 'convert' && flow.steps.length === 1) goal.format = step.value.format
    if (step.kind === 'strip') goal.removeMetadata = true
    if (step.kind === 'resize' && flow.steps.length === 1) {
      if (['width', 'exact'].includes(step.value.mode)) goal.width = step.value.width
      if (['height', 'exact'].includes(step.value.mode)) goal.height = step.value.height
    }
  }
  if (!flow.requirements) return goal
  // Explicit final targets are distinct from intermediate settings. A removal request
  // is never canceled by omitting it from the final checks.
  return {
    ...flow.requirements,
    removeMetadata: !!(goal.removeMetadata || flow.requirements.removeMetadata),
  }
}
export function encodingAfterLimit(steps: Step[]) {
  let hasBound = false
  for (const step of steps) {
    if (step.kind === 'rename') continue
    if (step.kind === 'photo' || (step.kind === 'compress' && step.value.mode === 'size'))
      hasBound = true
    else if (hasBound) return true
  }
  return false
}
export function review(facts: ImageFacts, goal: Requirements, filename?: string): Issue[] {
  const issues: Issue[] = []
  if (facts.format === 'unknown' || facts.width <= 0 || facts.height <= 0) issues.push('unknown')
  if (goal.format && goal.format !== facts.format) issues.push('format')
  if ((goal.width && goal.width !== facts.width) || (goal.height && goal.height !== facts.height))
    issues.push('dimensions')
  if (goal.maxBytes !== undefined && facts.bytes > goal.maxBytes) issues.push('bytes')
  if (goal.removeMetadata && facts.metadata !== 'clear') issues.push('metadata')
  if (filename && facts.format !== 'unknown') {
    const suffix = filename.split('.').pop()?.toLowerCase()
    if ((suffix === 'jpg' ? 'jpeg' : suffix) !== facts.format) issues.push('extension')
  }
  return issues
}
export function validRequirements(r: unknown): r is Requirements {
  if (!r || Array.isArray(r) || typeof r !== 'object') return false
  const keys = Object.keys(r)
  if (!keys.length) return false
  return keys.every((k) => {
    const v = Reflect.get(r, k)
    if (k === 'format') return ['jpeg', 'png', 'webp'].includes(v)
    if (k === 'width' || k === 'height') return Number.isInteger(v) && v >= 1 && v <= 16384
    if (k === 'maxBytes') return Number.isInteger(v) && v >= 1 && v <= 104857600
    if (k === 'removeMetadata') return v === true
    return false
  })
}
