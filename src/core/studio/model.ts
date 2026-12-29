import type { StudioVideo } from '../catalog'

export type AudioInfo = {
  number: number
  codec: string
  channels: number
  rate: number
  language: string
  bytes: number
  start: number
  duration: number
  decodable: boolean
}
export type MediaInfo = {
  container: string
  duration: number
  width: number
  height: number
  rotation: number
  fps: number
  codec: string
  videos: number
  hdr: boolean
  audio: AudioInfo[]
  extra: number
  decodable: boolean
  avc: boolean
  vp9: boolean
}
export type AudioType = 'mp3' | 'wav' | 'm4a'
export type OutputType = 'mp4' | 'webm' | AudioType | 'gif'
export type Limits = { bytes: number; pixels: number }
export type TimeSpan = { start: number; end: number }
export type MediaConfig = TimeSpan & {
  tool: StudioVideo
  target: number
  unit: 'MB' | 'MiB' | 'B'
  shortSide: number
  fpsLimit: number
  mute: boolean
  format: 'mp4' | 'webm'
  quality: number
  width: number
  colors: number
  fps: number
  repeat: number
  track: number
  audioType: AudioType
  bitrate: number
}
export type MediaOutput = {
  blob: Blob
  ext: OutputType | 'mov'
  seconds: number
  width: number
  height: number
  audio: number
  attempts: number
  frames?: number
  rate?: number
  channels?: number
  kept?: boolean
  copied?: boolean
  videoBytes?: number
}
export type Trial = { size: number; elapsed: number; length: number; ranges: number[] }
export type MediaJob =
  | { action: 'trial'; file: File; config: MediaConfig; limits: Limits }
  | { action: 'probe'; file: File; limits: Limits }
  | { action: 'render'; file: File; config: MediaConfig; limits: Limits }
  | { action: 'mp3'; samples: Float32Array<ArrayBuffer> }
  | { action: 'pcm'; file: File; track: number; range: TimeSpan; limits: Limits }
export type JobOutput<T extends MediaJob> = T extends { action: 'trial' }
  ? Trial
  : T extends { action: 'probe' }
    ? MediaInfo
    : T extends { action: 'pcm' }
      ? { samples: Float32Array<ArrayBuffer>; offset: number }
      : MediaOutput
export type Progress = (stage: string, fraction: number) => void
export function options(tool: StudioVideo): MediaConfig {
  return {
    tool,
    target: 2,
    unit: 'MB',
    shortSide: 0,
    fpsLimit: 0,
    mute: false,
    format: 'mp4',
    quality: 2000000,
    width: 320,
    colors: 128,
    fps: 10,
    repeat: 0,
    track: 1,
    audioType: 'mp3',
    bitrate: 128000,
    start: 0,
    end: 3,
  }
}
export function byteLimit({ target, unit }: Pick<MediaConfig, 'target' | 'unit'>) {
  const bytes = Math.floor(target * (unit === 'MiB' ? 1048576 : unit === 'MB' ? 1e6 : 1) + 1e-8)
  return Number.isSafeInteger(bytes) && bytes > 0 && (unit !== 'B' || Number.isInteger(target))
    ? bytes
    : 0
}
export function budget(meta: Pick<MediaInfo, 'audio' | 'duration'>, o: MediaConfig) {
  const total = byteLimit(o)
  const sound = o.mute
    ? 0
    : meta.audio.reduce(
        (sum, a) =>
          sum + (a.codec === 'aac' && a.bytes ? a.bytes : Math.ceil((a.duration * 96000) / 8)),
        0,
      )
  return { total, sound, rate: Math.floor(((Math.floor(total * 0.95) - sound) * 8) / meta.duration) }
}
export function retryRate(rate: number, actual: number, payload: number, limit: number) {
  const overhead = actual - payload
  if (payload <= 0 || overhead >= limit || actual <= limit) return 0
  return Math.floor((rate * (limit - overhead) * 0.94) / payload)
}
export function dimensions(meta: Pick<MediaInfo, 'width' | 'height'>, opt: MediaConfig) {
  const { width: w, height: h } = meta
  if (!w || !h) return { width: 0, height: 0 }
  if (opt.tool === 'gif') {
    const width = Math.min(w, Math.round(opt.width))
    return { width, height: Math.max(1, Math.round((width * h) / w)) }
  }
  const scale = opt.shortSide ? Math.min(1, opt.shortSide / Math.min(w, h)) : 1
  return scale === 1
    ? { width: w, height: h }
    : {
        width: Math.max(2, Math.round((w * scale) / 2) * 2),
        height: Math.max(2, Math.round((h * scale) / 2) * 2),
      }
}
export function gifFrames(o: MediaConfig) {
  const count = Math.ceil((o.end - o.start) * o.fps - 1e-7)
  if (
    !Number.isInteger(o.fps) ||
    o.fps < 5 ||
    o.fps > 15 ||
    count < 1 ||
    count > 150 ||
    !Number.isFinite(count) ||
    o.end - o.start > 10.00001
  )
    throw Error('range')
  const ticks = Math.round((o.end - o.start) * 100)
  // Round the cumulative presentation clock, keeping each GIF delay >= 20 ms.
  const list = Array.from({ length: count }, (_, i) => {
    const start = Math.min(ticks - 2, Math.round((i * 100) / o.fps)),
      end = i === count - 1 ? ticks : Math.min(ticks - 2, Math.round(((i + 1) * 100) / o.fps))
    return { at: o.start + i / o.fps, delay: (end - start) * 10 }
  })
  if (list.some((row) => row.delay < 20)) throw Error('range')
  return list
}
export function inRange(range: TimeSpan, duration: number) {
  return (
    Number.isFinite(range.start) &&
    Number.isFinite(range.end) &&
    range.start >= 0 &&
    range.end <= duration + 0.001 &&
    range.end - range.start >= 0.05
  )
}
export function timeCode(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00'
  const s = Math.floor(seconds)
  return (
    (s >= 3600 ? Math.floor(s / 3600) + ':' : '') +
    String(Math.floor(s / 60) % 60).padStart(2, '0') +
    ':' +
    String(s % 60).padStart(2, '0')
  )
}
export function outputName(code: string) {
  return (
    (
      {
        avc: 'H.264',
        hevc: 'H.265',
        vp9: 'VP9',
        vp8: 'VP8',
        av1: 'AV1',
        aac: 'AAC',
        opus: 'Opus',
        'pcm-s16': 'PCM 16',
      } as Record<string, string>
    )[code] ?? code.toUpperCase()
  )
}
