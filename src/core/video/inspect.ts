import {
  BlobSource,
  EncodedPacketSink,
  Input,
  MP4,
  QTFF,
  WEBM,
  MP3,
  FLAC,
  WAVE,
  OGG,
  ADTS,
  type InputVideoTrack,
} from 'mediabunny'
import { isoPolicy } from './header'
import { VideoError, type Progress, type VideoInfo, type VideoLimits } from './model'

export function mediaInput(file: Blob) {
  return new Input({
    formats: [MP4, QTFF, WEBM],
    source: new BlobSource(file, { maxCacheSize: 4 * 1024 ** 2 }),
  })
}

export async function isVideoFile(file: Blob) {
  return (await mediaKind(file)) === true
}
export async function mediaKind(file: Blob) {
  const input = new Input({
    formats: [MP4, QTFF, WEBM, MP3, FLAC, WAVE, OGG, ADTS],
    source: new BlobSource(file, { maxCacheSize: 1024 * 1024 }),
  })
  try {
    if ((await input.getVideoTracks()).length) return true
    return (await input.getAudioTracks()).length ? ('audio' as const) : false
  } catch {
    return false
  } finally {
    input.dispose()
  }
}

export const TIME_EPSILON = 1e-7
const MAX_SAMPLES = 250000

export function nalSize(config: VideoDecoderConfig | null) {
  const description = config?.description
  if (!description) return 0
  const bytes = ArrayBuffer.isView(description)
    ? new Uint8Array(description.buffer, description.byteOffset, description.byteLength)
    : new Uint8Array(description)
  if (bytes.length < 7 || bytes[0] !== 1) return 0
  return (bytes[4] & 3) + 1
}
// H.264 recovery points and container sync flags alone are insufficient. Only
// an IDR picture is admitted at the start of an independently decodable GOP.
export function isIdr(data: Uint8Array, lengthSize: number) {
  if (![1, 2, 4].includes(lengthSize)) return false
  let idr = false,
    at = 0
  while (at + lengthSize < data.length) {
    let length = 0
    for (let i = 0; i < lengthSize; i++) length = length * 256 + data[at++]
    if (!length || at + length > data.length || data[at] & 128) return false
    const type = data[at] & 31
    if (type === 5) idr = true
    if (type >= 1 && type <= 4) return false
    at += length
  }
  return idr && at === data.length
}

async function scanTimeline(track: InputVideoTrack, info: VideoInfo, progress: Progress) {
  const lengthSize = nalSize(await track.getDecoderConfig())
  if (!lengthSize) throw new VideoError('codec')
  const sink = new EncodedPacketSink(track)
  const samples: { pts: number; duration: number }[] = []
  const starts: number[] = []
  let sum = 0
  let maxEnd = 0,
    anchor = 0
  for await (const p of sink.packets()) {
    sum += p.byteLength
    if (sum > info.bytes) throw new VideoError('invalid')
    if (samples.length >= MAX_SAMPLES) throw new VideoError('tooLarge')
    if (
      !p.byteLength ||
      !Number.isFinite(p.timestamp + p.duration) ||
      p.duration <= 0 ||
      p.timestamp < anchor - TIME_EPSILON ||
      p.timestamp + p.duration > info.duration + TIME_EPSILON
    )
      throw new VideoError('timeline')
    if (p.type === 'key' && isIdr(p.data, lengthSize) && p.timestamp >= maxEnd - TIME_EPSILON) {
      anchor = p.timestamp
      starts.push(anchor)
    }
    if (!samples.length && (starts[0] !== 0 || p.timestamp !== 0)) throw new VideoError('timeline')
    samples.push({ pts: p.timestamp, duration: p.duration })
    maxEnd = Math.max(maxEnd, p.timestamp + p.duration)
    if (samples.length % 120 === 0)
      progress('read', Math.min(0.95, 0.15 + (0.8 * maxEnd) / info.duration))
  }
  if (!samples.length || Math.abs(maxEnd - info.duration) > TIME_EPSILON)
    throw new VideoError('timeline')
  // Presentation order may differ from decode order (B-frames). Reject gaps,
  // overlaps or a group whose displayed pictures straddle its start boundary.
  samples.sort((a, b) => a.pts - b.pts)
  let variable = false
  for (let i = 1; i < samples.length; i++) {
    const prev = samples[i - 1]
    if (Math.abs(samples[i].pts - prev.pts - prev.duration) > TIME_EPSILON)
      throw new VideoError('timeline')
    if (Math.abs(samples[i].duration - samples[0].duration) > 0.0005) variable = true
  }
  info.variable = variable
  info.fps = samples.length / info.duration
  info.boundaries = [...starts, info.duration]
}

export async function inspectMovie(
  input: Input,
  file: Blob,
  limits: VideoLimits,
  progress: Progress,
): Promise<VideoInfo> {
  progress('read', 0.02)
  if (!file.size || !(await input.canRead())) throw new VideoError('format')
  const format = await input.getFormat()
  const container = format === MP4 ? 'MP4' : format === QTFF ? 'MOV' : 'WebM'
  const policy = container === 'WebM' ? undefined : await isoPolicy(file)
  const videos = await input.getVideoTracks(),
    audio = await input.getAudioTracks()
  const track = videos[0]
  if (!track) throw new VideoError('noVideo')
  const duration = await track.computeDuration()
  const width = await track.getDisplayWidth(),
    height = await track.getDisplayHeight()
  if (
    !Number.isFinite(duration) ||
    duration <= 0 ||
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width < 1 ||
    height < 1
  )
    throw new VideoError('invalid')
  const info: VideoInfo = {
    bytes: file.size,
    container,
    width,
    height,
    duration,
    rotation: await track.getRotation(),
    codec: (await track.getCodec()) ?? '',
    videos: videos.length,
    audio: await Promise.all(audio.map(async (a) => (await a.getCodec()) ?? '')),
    hdr: await track.hasHighDynamicRange(),
    boundaries: [],
  }
  progress('read', 0.12)
  if (width * height > limits.pixels || width > 8192 || height > 8192) info.copyIssue = 'pixels'
  else if (file.size > limits.bytes) info.copyIssue = 'tooLarge'
  else if (
    videos.length !== 1 ||
    audio.length > 8 ||
    (policy && (policy.video !== 1 || policy.audio !== audio.length))
  )
    info.copyIssue = 'tracks'
  else if (info.hdr) info.copyIssue = 'hdr'
  else if (container === 'WebM' || info.codec !== 'avc') info.copyIssue = 'codec'
  else if (
    policy?.complex ||
    (await track.getFlip()) ||
    (await track.getCodedWidth()) * (await track.getCodedHeight()) !== width * height
  )
    info.copyIssue = 'timeline'
  if (!info.copyIssue) {
    try {
      await scanTimeline(track, info, progress)
    } catch (error) {
      if (!(error instanceof VideoError)) throw error
      info.copyIssue = error.code
    }
  }
  if (!info.fps && file.size <= limits.bytes) {
    const stats = await track.computePacketStats(120).catch(() => null)
    if (stats && Number.isFinite(stats.averagePacketRate) && stats.averagePacketRate > 0)
      info.fps = stats.averagePacketRate
  }
  progress('read', 1)
  return info
}
