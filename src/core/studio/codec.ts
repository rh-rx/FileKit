import {
  ADTS,
  MP3,
  MP4,
  WEBM,
  QTFF,
  WAVE,
  OGG,
  FLAC,
  Input,
  BlobSource,
  EncodedPacketSink,
  canEncodeVideo,
  BufferTarget,
  Output,
  Mp4OutputFormat,
  WebMOutputFormat,
  Mp3OutputFormat,
  WavOutputFormat,
  Conversion,
  AudioSampleSource,
  AudioSample,
  AudioSampleSink,
  type InputTrack,
  type ConversionOptions,
} from 'mediabunny'
import { registerAacEncoder } from '@mediabunny/aac-encoder'
import { registerMp3Encoder } from '@mediabunny/mp3-encoder'
import { isoPolicy } from '../video/header'
import { sameBytes } from '../video/verify'
import type { MediaInfo, OutputType, MediaOutput, Progress, AudioType, TimeSpan } from './model'
import { inRange } from './model'

// Custom encoders operate on local PCM. They are compiled into this worker.
registerMp3Encoder()
registerAacEncoder()
export function inputFor(file: Blob) {
  return new Input({
    formats: [MP4, WEBM, QTFF, MP3, WAVE, OGG, FLAC, ADTS],
    source: new BlobSource(file, { maxCacheSize: 4194304 }),
  })
}
export function requireValue(value: unknown, code = 'verification'): asserts value {
  if (!value) throw Error(code)
}
export async function packetBytes(track: InputTrack) {
  let bytes = 0,
    count = 0
  for await (const packet of new EncodedPacketSink(track).packets(undefined, undefined, {
    metadataOnly: true,
  })) {
    bytes += packet.byteLength
    if (++count > 1200000) throw Error('length')
  }
  return bytes
}
export async function inspect(input: Input, file: Blob): Promise<MediaInfo> {
  const format = await input.getFormat()
  if (format === MP4 || format === QTFF) await isoPolicy(file)
  const v = await input.getVideoTracks(),
    a = await input.getAudioTracks()
  requireValue(a.length || v.length, 'invalid')
  requireValue(a.length <= 8, 'tracks')
  const duration = await input.computeDuration()
  requireValue(Number.isFinite(duration) && duration > 0, 'invalid')
  const audio = await Promise.all(
    a.map(async (t) => {
      const start = await t.getFirstTimestamp()
      return {
        number: t.number,
        codec: (await t.getCodec()) || '?',
        language: await t.getLanguageCode(),
        channels: await t.getNumberOfChannels(),
        rate: await t.getSampleRate(),
        start,
        duration: (await t.computeDuration()) - start,
        bytes: await packetBytes(t),
        decodable: await t.canDecode().catch(() => false),
      }
    }),
  )
  const t = v[0]
  return {
    container:
      format === MP4 ? 'MP4' : format === WEBM ? 'WebM' : format === QTFF ? 'MOV' : format.name,
    duration,
    audio,
    videos: v.length,
    extra: (await input.getTracks()).length - v.length - a.length,
    width: t ? await t.getDisplayWidth() : 0,
    height: t ? await t.getDisplayHeight() : 0,
    codec: t ? (await t.getCodec()) || '?' : '',
    rotation: t ? await t.getRotation() : 0,
    hdr: t ? await t.hasHighDynamicRange() : false,
    fps: t ? (await t.computePacketStats(180)).averagePacketRate : 0,
    decodable: t ? await t.canDecode().catch(() => false) : false,
    avc: !!t && (await canEncodeVideo('avc').catch(() => false)),
    vp9: !!t && (await canEncodeVideo('vp9').catch(() => false)),
  }
}

const formats = {
  mp4: Mp4OutputFormat,
  webm: WebMOutputFormat,
  mp3: Mp3OutputFormat,
  wav: WavOutputFormat,
  m4a: Mp4OutputFormat,
}
const types = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
}
export async function convert(
  input: Input,
  ext: Exclude<OutputType, 'gif'>,
  opts: Pick<ConversionOptions, 'video' | 'audio' | 'trim'>,
  expected: number,
  progress: (n: number) => void,
) {
  const target = new BufferTarget()
  const output = new Output({ format: new formats[ext](), target })
  const task = await Conversion.init({
    input,
    output,
    ...opts,
    copy: { mode: 'preferred' },
    tags: {},
    showWarnings: false,
  })
  requireValue(task.isValid && task.utilizedTracks.length === expected, 'codec')
  task.onProgress = (n) => progress(Math.min(n, 1))
  await task.execute()
  requireValue(target.buffer?.byteLength)
  return new Blob([target.buffer], { type: types[ext] })
}
export async function samePackets(a: InputTrack, b: InputTrack) {
  const reader = new EncodedPacketSink(b).packets()
  let count = 0
  try {
    for await (const pkt of new EncodedPacketSink(a).packets()) {
      const actual = await reader.next()
      if (actual.done || !sameBytes(pkt.data, actual.value.data)) return false
      count++
    }
    return count > 0 && (await reader.next()).done
  } finally {
    await reader.return()
  }
}
async function checkAudio(
  blob: Blob,
  ext: AudioType,
  expected: number,
  source?: InputTrack,
): Promise<MediaOutput> {
  const output = inputFor(blob)
  try {
    const tracks = await output.getAudioTracks(),
      track = tracks[0]
    requireValue(tracks.length === 1 && !(await output.getVideoTracks()).length)
    const codec = await track.getCodec(),
      rate = await track.getSampleRate(),
      channels = await track.getNumberOfChannels()
    requireValue(codec === { m4a: 'aac', mp3: 'mp3', wav: 'pcm-s16' }[ext] && rate > 0 && channels > 0)
    const seconds = (await track.computeDuration()) - (await track.getFirstTimestamp())
    requireValue(Math.abs(seconds - expected) < Math.max(0.125, 2304 / rate + 0.05))
    const copied = !!source && (await samePackets(source, track))
    if (await track.canDecode()) {
      const sink = new AudioSampleSink(track)
      const piece = await sink.getSample(
        Math.max(0, await track.getFirstTimestamp()) + Math.min(0.04, seconds / 2),
      )
      requireValue(piece && piece.numberOfFrames > 0)
      piece.close()
    } else requireValue(copied, 'codec')
    return { blob, ext, seconds, width: 0, height: 0, rate, channels, audio: 1, attempts: 1, copied }
  } finally {
    output.dispose()
  }
}
export async function audioFile(
  input: Input,
  meta: MediaInfo,
  o: TimeSpan & { track: number; audioType: AudioType; bitrate: number },
  progress: Progress,
  pcm = false,
) {
  const a = meta.audio.find((t) => t.number === o.track)
  requireValue(a, 'noAudio')
  const start = Math.max(0, o.start, a.start),
    end = Math.min(meta.duration, o.end, a.start + a.duration)
  requireValue(inRange({ start, end }, meta.duration), 'range')
  const full = o.start === 0 && o.end >= meta.duration - 0.001
  const ext = o.audioType
  const pass = full && ext === 'm4a' && a.codec === 'aac'
  const expected = end - start
  const rate = pcm ? 16000 : Math.min(a.rate, 48000)
  const channels = pcm ? 1 : Math.min(a.channels, 2)
  if (ext === 'wav')
    requireValue((pcm ? 16000 : a.rate * a.channels) * expected * 2 <= 192 * 1024 * 1024, 'length')
  requireValue(a.decodable || pass, 'codec')
  const source = (await input.getAudioTracks()).find((t) => t.number === o.track)
  const blob = await convert(
    input,
    ext,
    {
      video: { discard: true },
      audio: (t) =>
        t.number !== o.track
          ? { discard: true }
          : pass
            ? { codec: 'aac' }
            : ext === 'wav'
              ? {
                  codec: 'pcm-s16',
                  sampleRate: pcm ? 16000 : a.rate,
                  numberOfChannels: pcm ? 1 : a.channels,
                  forceTranscode: true,
                }
              : {
                  codec: ext === 'm4a' ? 'aac' : 'mp3',
                  bitrate: o.bitrate,
                  numberOfChannels: channels,
                  sampleRate: rate,
                  forceTranscode: true,
                },
      trim: full ? undefined : { start, end },
    },
    1,
    (n) => progress('audio', n * 0.93),
  )
  progress('verify', 0.95)
  const checked = await checkAudio(blob, ext, expected, pass ? source : undefined)
  return checked
}
// Parse the actual WAVE chunk directory. The data chunk need not start at byte 44.
export async function waveform(blob: Blob) {
  const raw = await blob.arrayBuffer()
  const view = new DataView(raw)
  for (let off = 12; off + 8 <= raw.byteLength;) {
    const size = view.getUint32(off + 4, true)
    if (view.getUint32(off) === 0x64617461) {
      requireValue(size > 0 && off + 8 + size <= raw.byteLength && size % 2 === 0)
      const pcm = new Float32Array(size / 2)
      for (let i = 0; i < pcm.length; i++) pcm[i] = view.getInt16(off + 8 + 2 * i, true) / 32768
      return pcm
    }
    off += 8 + size + (size % 2)
  }
  throw Error('verification')
}
export async function encodeSpeech(samples: Float32Array<ArrayBuffer>, progress: Progress) {
  const target = new BufferTarget()
  const output = new Output({ format: new Mp3OutputFormat(), target })
  const source = new AudioSampleSource({ codec: 'mp3', bitrate: 64000 })
  output.addAudioTrack(source)
  await output.start()
  for (let i = 0; i < samples.length; i += 16000) {
    const block = new AudioSample({
      data: samples.subarray(i, i + 16000),
      format: 'f32',
      numberOfChannels: 1,
      sampleRate: 16000,
      timestamp: i / 16000,
    })
    try {
      await source.add(block)
    } finally {
      block.close()
    }
    progress('encode', (0.9 * i) / samples.length)
  }
  source.close()
  await output.finalize()
  requireValue(target.buffer?.byteLength)
  progress('verify', 0.95)
  return checkAudio(new Blob([target.buffer], { type: 'audio/mpeg' }), 'mp3', samples.length / 16000)
}
