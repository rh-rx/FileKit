import { EncodedPacketSink, MP4, type Input, type InputTrack } from 'mediabunny'
import { isIdr, mediaInput, nalSize } from './inspect'
import { selectedPackets } from './packets'
import {
  VideoError,
  type ExportPlan,
  type MovieResult,
  type Progress,
  type Span,
  type VideoInfo,
} from './model'

function check(value: unknown): asserts value {
  if (!value) throw new VideoError('verification')
}
export function sameBytes(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}

// Demux the new file from scratch. Compare source and output sample payloads
// in decode order and check the presentation times independently of the muxer.
async function verifyTrack(original: InputTrack, result: InputTrack, range: Span, progress: Progress) {
  const duration = range.end - range.start
  const video = result.isVideoTrack()
  const configLength = video ? nalSize(await result.getDecoderConfig()) : 0
  const reader = new EncodedPacketSink(result).packets()
  let packets = 0,
    end = 0
  try {
    for await (const expected of selectedPackets(original, range)) {
      const item = await reader.next()
      check(!item.done)
      const actual = item.value
      check(
        actual.duration > 0 &&
          actual.timestamp >= 0 &&
          actual.timestamp + actual.duration <= duration + 0.0001,
      )
      check(
        Math.abs(actual.timestamp - expected.timestamp) < 0.0001 &&
          Math.abs(actual.duration - expected.duration) < 0.0001,
      )
      check(sameBytes(expected.data, actual.data))
      if (packets === 0 && video)
        check(actual.type === 'key' && actual.timestamp === 0 && isIdr(actual.data, configLength))
      end = Math.max(end, actual.timestamp + actual.duration)
      if (++packets % 100 === 0 && video) progress('check', 0.1 + (0.7 * end) / duration)
    }
    check(packets > 0 && (await reader.next()).done)
    check(Math.abs(duration - end) < (video ? 0.0001 : 0.051))
    return packets
  } finally {
    await reader.return()
  }
}

export async function verifyMovie(
  source: Input,
  info: VideoInfo,
  plan: ExportPlan,
  blob: Blob,
  progress: Progress,
): Promise<MovieResult> {
  progress('check', 0)
  check(blob.size > 0 && blob.type === 'video/mp4')
  const output = mediaInput(blob)
  try {
    check((await output.getFormat()) === MP4)
    const tracks = await output.getTracks()
    const videos = await output.getVideoTracks()
    const audio = await output.getAudioTracks()
    check(
      videos.length === 1 &&
        audio.length === (plan.mute ? 0 : info.audio.length) &&
        tracks.length === 1 + audio.length,
    )
    const video = videos[0]
    check((await video.getCodec()) === 'avc')
    const width = await video.getDisplayWidth(),
      height = await video.getDisplayHeight(),
      rotation = await video.getRotation()
    check(
      width === info.width &&
        height === info.height &&
        rotation === info.rotation &&
        !(await video.getFlip()),
    )
    const duration = await video.computeDuration()
    check(Math.abs(duration - (plan.range.end - plan.range.start)) < 0.0001)
    check(Math.abs((await output.computeDuration()) - duration) < 0.0001)
    const packets = await verifyTrack((await source.getVideoTracks())[0], video, plan.range, progress)
    const originals = await source.getAudioTracks()
    for (let i = 0; i < audio.length; i++) {
      const track = audio[i]
      check((await track.getCodec()) === 'aac')
      check((await track.getSampleRate()) === (await originals[i].getSampleRate()))
      check((await track.getNumberOfChannels()) === (await originals[i].getNumberOfChannels()))
      await verifyTrack(originals[i], track, plan.range, progress)
      progress('check', 0.8 + (0.19 * (i + 1)) / audio.length)
    }
    progress('check', 1)
    return { blob, width, height, duration, rotation, audio: audio.length, packets }
  } finally {
    output.dispose()
  }
}
