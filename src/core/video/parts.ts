import { VideoError } from './model'

interface Part {
  at: number
  data: Blob
}

// The MP4 writer streams mdat, then patches its length by writing backwards.
// Keep immutable slices for the patches rather than doubling a large JS buffer.
// No File System Access permission, site storage or permanent temp file is used.
export class MovieParts {
  private pieces: Part[] = []
  constructor(private limit: number) {}

  write(at: number, bytes: Uint8Array<ArrayBuffer>) {
    const end = at + bytes.byteLength
    if (at < 0 || !Number.isSafeInteger(end) || end > this.limit) throw new VideoError('memory')
    if (!bytes.byteLength) return
    const part = { at, data: new Blob([bytes]) }
    const last = this.pieces[this.pieces.length - 1]
    if (!last || last.at + last.data.size <= at) {
      this.pieces.push(part)
      return
    }
    const keep: Part[] = []
    for (const old of this.pieces) {
      const right = old.at + old.data.size
      if (right <= at || old.at >= end) {
        keep.push(old)
        continue
      }
      if (old.at < at) keep.push({ at: old.at, data: old.data.slice(0, at - old.at) })
      if (right > end) keep.push({ at: end, data: old.data.slice(end - old.at) })
    }
    keep.push(part)
    this.pieces = keep.sort((a, b) => a.at - b.at)
  }

  finish() {
    let size = 0
    for (const p of this.pieces) {
      if (p.at !== size) throw new VideoError('verification')
      size += p.data.size
    }
    if (!size) throw new VideoError('verification')
    const movie = new Blob(
      this.pieces.map((p) => p.data),
      { type: 'video/mp4' },
    )
    this.pieces = []
    return movie
  }
}
