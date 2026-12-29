export type VideoTool = 'cover' | 'mute' | 'trim'
export type CoverFormat = 'jpeg' | 'png'
export type Container = 'MP4' | 'MOV' | 'WebM'
export type VideoIssue =
  | 'format'
  | 'noVideo'
  | 'encrypted'
  | 'invalid'
  | 'timeline'
  | 'codec'
  | 'tracks'
  | 'tooLarge'
  | 'pixels'
  | 'hdr'
  | 'decode'
  | 'unsupportedAudio'
  | 'noAudio'
  | 'selection'
  | 'unsafe'
  | 'sync'
  | 'verification'
  | 'worker'
  | 'capture'
  | 'canceled'
  | 'sample'
  | 'timeout'
  | 'memory'

export class VideoError extends Error {
  constructor(readonly code: VideoIssue) {
    super(code)
  }
}
export function issueOf(error: unknown, fallback: VideoIssue): VideoIssue {
  if (error instanceof VideoError) return error.code
  if (error instanceof RangeError) return 'memory'
  if (error instanceof Error && /encrypted|resolveKeyId|decrypt/i.test(error.message))
    return 'encrypted'
  return fallback
}

export type VideoLimits = { bytes: number; pixels: number }
export function videoLimits(compact: boolean): VideoLimits {
  return compact
    ? { bytes: 48 * 1024 ** 2, pixels: 2560 * 1440 }
    : { bytes: 160 * 1024 ** 2, pixels: 4096 * 2304 }
}
export interface VideoInfo {
  bytes: number
  container: Container
  width: number
  height: number
  rotation: number
  duration: number
  codec: string
  videos: number
  audio: string[]
  fps?: number
  variable?: boolean
  hdr: boolean
  boundaries: number[]
  copyIssue?: VideoIssue
}
export interface Span {
  start: number
  end: number
}
export type ExportPlan = { tool: 'mute' | 'trim'; range: Span; mute: boolean }
export type VideoJob =
  | { action: 'detect'; files: File[] }
  | { action: 'inspect'; file: File; limits: VideoLimits }
  | { action: 'export'; file: File; limits: VideoLimits; plan: ExportPlan }
export type MovieResult = {
  blob: Blob
  width: number
  height: number
  duration: number
  audio: number
  packets: number
  rotation: number
}
export type Stage = 'read' | 'copy' | 'check' | 'sample'
export type Progress = (stage: Stage, fraction: number) => void
export type VideoReply =
  | { type: 'progress'; stage: Stage; fraction: number }
  | { type: 'error'; code: VideoIssue }
  | { type: 'done'; result: VideoInfo | MovieResult | (boolean | 'audio')[] }
export type JobResult<T extends VideoJob> = T extends { action: 'detect' }
  ? (boolean | 'audio')[]
  : T extends { action: 'inspect' }
    ? VideoInfo
    : MovieResult

export function validRange(span: Span, duration: number) {
  return (
    Number.isFinite(span.start) &&
    Number.isFinite(span.end) &&
    span.start >= 0 &&
    span.end > span.start &&
    span.end <= duration
  )
}
// Boundaries are exact source timestamps. Rounding to milliseconds is for display only.
export function safeRange(request: Span, boundaries: number[]): Span | null {
  const duration = boundaries[boundaries.length - 1]
  if (!validRange(request, duration)) return null
  const start = boundaries.find((b) => b >= request.start)
  if (start === undefined) return null
  for (let i = boundaries.length - 1; i >= 0; i--) {
    const end = boundaries[i]
    if (end <= request.end) return end > start ? { start, end } : null
  }
  return null
}
export const sameRange = (a: Span, b: Span) => a.start === b.start && a.end === b.end
export function assertPlan(info: VideoInfo, plan: ExportPlan) {
  if (info.copyIssue) throw new VideoError(info.copyIssue)
  const { tool, range, mute } = plan
  if (tool === 'mute') {
    if (!info.audio.length) throw new VideoError('noAudio')
    if (!mute || range.start !== 0 || range.end !== info.duration) throw new VideoError('unsafe')
  }
  if (!mute && info.audio.some((codec) => codec !== 'aac')) throw new VideoError('unsupportedAudio')
  const safe = safeRange(range, info.boundaries)
  if (!safe || !sameRange(range, safe)) throw new VideoError('unsafe')
}

export const roundTime = (t: number) => Math.round(t * 1000) / 1000
export function clockTime(value: number, precision = 3) {
  const unit = 10 ** precision
  const ticks = Math.round(Math.max(0, value || 0) * unit)
  const seconds = Math.floor(ticks / unit)
  const pad = (n: number) => String(n).padStart(2, '0')
  return (
    (seconds >= 3600 ? pad(Math.floor(seconds / 3600)) + ':' : '') +
    pad(Math.floor(seconds / 60) % 60) +
    ':' +
    pad(seconds % 60) +
    (precision ? '.' + String(ticks % unit).padStart(precision, '0') : '')
  )
}
export function codecLabel(codec: string) {
  if (codec === 'avc') return 'H.264'
  if (codec === 'hevc') return 'HEVC'
  if (codec === 'opus') return 'Opus'
  return codec.toUpperCase()
}
