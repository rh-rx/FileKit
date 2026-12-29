import {
  CanvasSink,
  EncodedPacketSink,
  MP4,
  WEBM,
  VideoSampleSink,
  type Input,
  type ConversionVideoOptions,
} from 'mediabunny'
import { quantize, applyPalette, GIFEncoder } from 'gifenc'
import {
  budget,
  byteLimit,
  dimensions,
  gifFrames,
  inRange,
  retryRate,
  type MediaConfig,
  type MediaInfo,
  type MediaJob,
  type MediaOutput,
  type Progress,
} from './model'
import {
  audioFile,
  convert,
  encodeSpeech,
  inputFor,
  inspect,
  packetBytes,
  requireValue,
  samePackets,
  waveform,
} from './codec'
import { VideoError } from '../video/model'

const report: Progress = (stage, fraction) => self.postMessage({ type: 'progress', stage, fraction })
async function gif(input: Input, info: MediaInfo, o: MediaConfig): Promise<MediaOutput> {
  requireValue(inRange(o, info.duration), 'range')
  const { width, height } = dimensions(info, o)
  const frames = gifFrames(o)
  requireValue(
    width >= 1 && width <= 640 && height <= 1800 && width * height * frames.length <= 48_000_000,
    'pixels',
  )
  requireValue([32, 64, 128, 256].includes(o.colors), 'range')
  const track = (await input.getVideoTracks())[0]
  const sink = new CanvasSink(track, { width, height, fit: 'contain', poolSize: 2 })
  const encoder = GIFEncoder()
  let i = 0
  const first = Math.max(await track.getFirstTimestamp(), 0)
  const end = await track.computeDuration()
  requireValue(o.start >= first - 0.05 && o.end <= end + 0.05, 'range')
  for await (const frame of sink.canvasesAtTimestamps(frames.map((f) => Math.max(first, f.at)))) {
    requireValue(frame, 'decode')
    const ctx = frame.canvas.getContext('2d', { willReadFrequently: true })
    requireValue(ctx && 'getImageData' in ctx, 'decode')
    const pixels = ctx.getImageData(0, 0, width, height).data
    const palette = quantize(pixels, o.colors)
    encoder.writeFrame(applyPalette(pixels, palette), width, height, {
      palette,
      delay: frames[i].delay,
      repeat: o.repeat,
    })
    report('gif', ++i / frames.length)
  }
  encoder.finish()
  const data = new Uint8Array(encoder.bytes())
  requireValue(i === frames.length && data[0] === 71 && data.at(-1) === 59)
  return {
    blob: new Blob([data], { type: 'image/gif' }),
    ext: 'gif',
    width,
    height,
    frames: i,
    seconds: frames.reduce((n, f) => n + f.delay, 0) / 1000,
    audio: 0,
    attempts: 1,
  }
}
// Sample the opening and a later high-payload second. The extrapolation is
// labelled as an estimate, never used to decide whether a file meets a limit.
async function trial(input: Input, info: MediaInfo, o: MediaConfig) {
  const { rate, sound } = budget(info, o)
  requireValue(rate >= 32000, 'budget')
  requireValue(info.avc && info.decodable, 'codec')
  const t = (await input.getVideoTracks())[0]
  const bins = new Map<number, number>()
  const duration = Math.min(await t.computeDuration(), info.duration)
  for await (const pkt of new EncodedPacketSink(t).packets(undefined, undefined, {
    metadataOnly: true,
  })) {
    const i = Math.floor(pkt.timestamp)
    if (i >= 1 && i + 1 <= duration) bins.set(i, (bins.get(i) ?? 0) + pkt.byteLength)
  }
  const ranges = [0]
  if (bins.size) ranges.push([...bins.entries()].sort((a, b) => b[1] - a[1])[0][0])
  const size = dimensions(info, o)
  const begin = performance.now()
  let bytes = 0,
    length = 0
  for (const [i, start] of ranges.entries()) {
    const end = Math.min(duration, start + 1)
    const blob = await convert(
      input,
      'mp4',
      {
        audio: { discard: true },
        trim: { start, end },
        video: {
          codec: 'avc',
          bitrate: Math.min(90_000_000, rate),
          ...size,
          fit: 'contain',
          forceTranscode: true,
          keyFrameInterval: 2,
          frameRate: o.fpsLimit && o.fpsLimit < info.fps ? o.fpsLimit : undefined,
        },
      },
      1,
      (n) => report('trial', (i + n) / ranges.length),
    )
    bytes += blob.size
    length += end - start
  }
  requireValue(length > 0, 'range')
  return {
    ranges,
    length,
    size: Math.ceil((bytes * duration) / length + sound),
    elapsed: Math.ceil(((performance.now() - begin) * duration) / (length * 1000)),
  }
}
async function video(input: Input, file: File, info: MediaInfo, o: MediaConfig): Promise<MediaOutput> {
  const compress = o.tool === 'video-compress'
  const ext = compress ? 'mp4' : o.format
  const { width, height } = dimensions(info, o),
    resized = width !== info.width || height !== info.height
  const reencode = compress || resized || !!o.fpsLimit
  const audioCount = o.mute ? 0 : info.audio.length
  const { total, rate } = budget(info, o)
  if (compress) requireValue(byteLimit(o) > 0, 'budget')
  if (
    !o.mute &&
    !resized &&
    !o.fpsLimit &&
    ((compress && file.size <= total) ||
      (!compress &&
        info.container.toLowerCase() === ext &&
        info.codec === (ext === 'mp4' ? 'avc' : 'vp9') &&
        info.audio.every((a) => a.codec === (ext === 'mp4' ? 'aac' : 'opus'))))
  ) {
    return {
      blob: file,
      ext: info.container.toLowerCase() as 'mp4' | 'mov' | 'webm',
      seconds: info.duration,
      width,
      height,
      audio: audioCount,
      attempts: 0,
      kept: true,
    }
  }
  const codec = ext === 'mp4' ? 'avc' : 'vp9'
  const copyVideo = !reencode && info.codec === codec
  requireValue(copyVideo || ((codec === 'avc' ? info.avc : info.vp9) && info.decodable), 'codec')
  if (compress) requireValue(rate >= 32000, 'budget')
  const size = dimensions(info, o)
  const original = (await input.getVideoTracks())[0]
  const audioIn = await input.getAudioTracks()
  async function attempt(bps: number, pass: number): Promise<MediaOutput> {
    const config: ConversionVideoOptions = copyVideo
      ? { codec }
      : {
          codec,
          bitrate: Math.min(90000000, bps),
          keyFrameInterval: 2,
          forceTranscode: true,
          ...(resized ? { ...size, fit: 'contain' } : {}),
          frameRate: o.fpsLimit && o.fpsLimit < info.fps ? o.fpsLimit : undefined,
        }
    const blob = await convert(
      input,
      ext,
      {
        video: config,
        audio: async (a) => {
          if (o.mute) return { discard: true }
          const codec = ext === 'webm' ? 'opus' : 'aac'
          if ((await a.getCodec()) === codec) return { codec }
          return {
            codec,
            bitrate: 96000,
            numberOfChannels: Math.min(2, await a.getNumberOfChannels()),
            sampleRate: 48000,
            forceTranscode: true,
          }
        },
      },
      1 + audioCount,
      (n) => report(pass === 1 ? 'encode' : 'retry', n * 0.9),
    )
    report('verify', 0.92)
    const out = inputFor(blob)
    try {
      requireValue((await out.getFormat()) === (ext === 'mp4' ? MP4 : WEBM))
      const tracks = await out.getVideoTracks(),
        audioOut = await out.getAudioTracks()
      requireValue(tracks.length === 1 && audioOut.length === audioCount)
      const track = tracks[0],
        seconds = await out.computeDuration()
      requireValue(
        (await track.getCodec()) === codec &&
          (await track.getDisplayWidth()) === width &&
          (await track.getDisplayHeight()) === height,
      )
      requireValue(
        Math.abs(seconds - info.duration) <= 0.13 &&
          Math.abs((await track.computeDuration()) - (await original.computeDuration())) <= 0.1,
      )
      let copied = copyVideo && (await samePackets(original, track))
      for (const [index, a] of audioOut.entries()) {
        const source = audioIn[index]
        requireValue((await a.getCodec()) === (ext === 'mp4' ? 'aac' : 'opus'))
        const offset = (await source.getFirstTimestamp()) - (await original.getFirstTimestamp())
        const delay = (await a.getFirstTimestamp()) - (await track.getFirstTimestamp())
        requireValue(
          Math.abs(offset - delay) <= 0.051 &&
            Math.abs((await a.computeDuration()) - (await source.computeDuration())) <= 0.125,
          'sync',
        )
        if (copied) copied = await samePackets(source, a)
      }
      if (await track.canDecode()) {
        const sink = new VideoSampleSink(track)
        const first = Math.max(0, await track.getFirstTimestamp()),
          end = await track.computeDuration()
        for await (const sample of sink.samplesAtTimestamps([
          first,
          (first + end) / 2,
          Math.max(first, end - 0.04),
        ])) {
          requireValue(sample, 'decode')
          sample.close()
        }
      } else requireValue(copied, 'codec')
      return {
        blob,
        ext,
        width,
        height,
        audio: audioCount,
        seconds,
        copied,
        attempts: pass,
        videoBytes: await packetBytes(track),
      }
    } finally {
      out.dispose()
    }
  }
  const first = await attempt(compress ? rate : o.quality, 1)
  if (!compress || first.blob.size <= total) return first
  const next = retryRate(rate, first.blob.size, first.videoBytes ?? 0, total)
  if (next < 32000) return first
  const second = await attempt(next, 2)
  return second.blob.size < first.blob.size ? second : { ...first, attempts: 2 }
}
async function run(job: MediaJob) {
  if (job.action === 'mp3') return encodeSpeech(job.samples, report)
  requireValue(job.file.size > 0, 'invalid')
  requireValue(job.file.size <= job.limits.bytes, 'tooLarge')
  const input = inputFor(job.file)
  try {
    report('read', 0.01)
    const info = await inspect(input, job.file)
    if (job.action === 'probe') return info
    if (job.action === 'pcm') {
      requireValue(job.range.end - job.range.start <= 1800.01, 'length')
      const a = info.audio.find((a) => a.number === job.track)
      requireValue(a, 'noAudio')
      const result = await audioFile(
        input,
        info,
        { ...job.range, track: job.track, audioType: 'wav', bitrate: 256000 },
        report,
        true,
      )
      const samples = await waveform(result.blob)
      return { samples, offset: Math.max(0, job.range.start, a.start) }
    }
    const o = job.config
    if (o.tool === 'extract') return await audioFile(input, info, o, report)
    requireValue(info.videos > 0, 'noVideo')
    requireValue(info.videos === 1, 'tracks')
    requireValue(
      info.width * info.height <= job.limits.pixels && info.width <= 8192 && info.height <= 8192,
      'pixels',
    )
    requireValue(!info.hdr, 'hdr')
    requireValue(['avc', 'vp9', 'vp8', 'av1'].includes(info.codec), 'codec')
    if (job.action === 'trial') return await trial(input, info, o)
    if (o.tool === 'gif') return await gif(input, info, o)
    requireValue(info.duration <= 1800, 'length')
    return await video(input, job.file, info, o)
  } finally {
    input.dispose()
  }
}
self.onmessage = async ({ data }: MessageEvent<MediaJob>) => {
  try {
    const result = await run(data)
    self.postMessage(
      { type: 'result', result },
      { transfer: 'samples' in result ? [result.samples.buffer] : [] },
    )
  } catch (e) {
    if (import.meta.env?.DEV) console.warn(e)
    const message = e instanceof VideoError ? e.code : e instanceof Error ? e.message : 'invalid'
    const code = /^[A-Za-z]+$/.test(message)
      ? message
      : /encrypt|drm|decrypt/i.test(message)
        ? 'encrypted'
        : /encoder|decode|codec/i.test(message)
          ? 'codec'
          : e instanceof RangeError
            ? 'memory'
            : 'invalid'
    self.postMessage({ type: 'error', code })
  }
}
