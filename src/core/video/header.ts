import { VideoError, type Container } from './model'

const ascii = (data: Uint8Array, at: number, n = 4) => String.fromCharCode(...data.subarray(at, at + n))

// A brand identifies a candidate container, never a playable video.
export function videoSignature(data: Uint8Array): Container | undefined {
  if (data.length < 12) return
  if (data[0] === 0x1a && data[1] === 0x45 && data[2] === 0xdf && data[3] === 0xa3) {
    if (ascii(data, 4, Math.min(256, data.length - 4)).includes('webm')) return 'WebM'
    return
  }
  if (ascii(data, 4) !== 'ftyp') return
  const size = new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(0)
  if (size < 16) return
  const brands = [ascii(data, 8)]
  for (let pos = 16; pos + 4 <= Math.min(data.length, size); pos += 4) brands.push(ascii(data, pos))
  if (
    brands.some((b) =>
      /^(avif|avis|mif1|msf1|heic|heix|hevc|hevx|heis|hevm|hevs|heim|M4A |M4B |M4P )$/.test(b),
    )
  )
    return
  return brands[0] === 'qt  ' ? 'MOV' : 'MP4'
}

// Look at actual ISO box headers, skipping the mdat payload. Keep complex edit
// lists, multi-description and fragmented timelines out of the direct-copy path.
export async function isoPolicy(file: Blob) {
  let complex = false,
    count = 0
  const flags = { video: 0, audio: 0 }
  let windowStart = -1,
    bytes = new Uint8Array()
  async function visit(start: number, end: number, depth: number) {
    if (depth > 8) throw new VideoError('invalid')
    for (let at = start; at + 8 <= end;) {
      if (++count > 10000) throw new VideoError('invalid')
      if (at < windowStart || at + 64 > windowStart + bytes.length) {
        windowStart = at
        bytes = new Uint8Array(await file.slice(at, at + 32768).arrayBuffer())
      }
      const offset = at - windowStart
      const view = new DataView(bytes.buffer, offset)
      let size = view.getUint32(0)
      const name = ascii(bytes, offset + 4)
      let header = 8
      if (size === 1) {
        size = Number(view.getBigUint64(8))
        header = 16
      } else if (size === 0) size = end - at
      if (!Number.isSafeInteger(size) || size < header || at + size > end)
        throw new VideoError('invalid')
      if (['pssh', 'tenc', 'senc', 'sinf'].includes(name)) throw new VideoError('encrypted')
      if (['mvex', 'moof'].includes(name)) complex = true
      if (name === 'hdlr' && size >= header + 12) {
        const type = ascii(bytes, offset + header + 8)
        if (type === 'vide') flags.video++
        if (type === 'soun') flags.audio++
      }
      if (name === 'elst' || name === 'stsd') {
        if (size < header + 8) throw new VideoError('invalid')
        const n = view.getUint32(header + 4)
        if (n !== 1) complex = true
        if (name === 'elst' && n === 1) {
          const rateOffset = header + 8 + (view.getUint8(header) === 1 ? 16 : 8)
          if (size < rateOffset + 4 || view.getUint32(rateOffset) !== 65536) complex = true
        }
        if (name === 'stsd' && n > 0) {
          if (size < header + 16) throw new VideoError('invalid')
          if (/^enc[avst]$/.test(ascii(bytes, offset + header + 12))) throw new VideoError('encrypted')
        }
      }
      if (['moov', 'trak', 'mdia', 'minf', 'stbl', 'edts'].includes(name)) {
        await visit(at + header, at + size, depth + 1)
      }
      at += size
    }
  }
  await visit(0, file.size, 0)
  return { complex, ...flags }
}
