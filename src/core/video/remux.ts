import {
  StreamTarget,
  type StreamTargetChunk,
  EncodedAudioPacketSource,
  EncodedVideoPacketSource,
  Mp4OutputFormat,
  Output,
  type Input,
} from 'mediabunny'
import { MovieParts } from './parts'
import { selectedPackets } from './packets'
import { assertPlan, VideoError, type ExportPlan, type Progress, type VideoInfo } from './model'
import { verifyMovie } from './verify'

export async function remuxMovie(input: Input, info: VideoInfo, plan: ExportPlan, progress: Progress) {
  assertPlan(info, plan)
  const video = (await input.getVideoTracks())[0]
  const audio = plan.mute ? [] : await input.getAudioTracks()
  const parts = new MovieParts(info.bytes + 8 * 1024 ** 2)
  const stream = new WritableStream<StreamTargetChunk>({
    write({ position, data }) {
      parts.write(position, data)
    },
  })
  const target = new StreamTarget(stream, { chunked: true, chunkSize: 1024 ** 2 })
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: false }), target })
  const vs = new EncodedVideoPacketSource('avc')
  output.addVideoTrack(vs, { rotation: await video.getRotation() })
  const sources = audio.map(() => {
    const source = new EncodedAudioPacketSource('aac')
    output.addAudioTrack(source)
    return source
  })
  const { range } = plan
  const copyVideo = async () => {
    const config = await video.getDecoderConfig()
    if (!config) throw new VideoError('codec')
    let n = 0,
      position = 0
    for await (const packet of selectedPackets(video, range)) {
      await vs.add(packet, n ? undefined : { decoderConfig: config })
      position = Math.max(position, packet.timestamp + packet.duration)
      if (++n % 60 === 0) progress('copy', (0.94 * position) / (range.end - range.start))
    }
    vs.close()
  }
  const copyAudio = async (source: EncodedAudioPacketSource, i: number) => {
    const config = await audio[i].getDecoderConfig()
    if (!config) throw new VideoError('unsupportedAudio')
    let first = true
    for await (const packet of selectedPackets(audio[i], range)) {
      await source.add(packet, first ? { decoderConfig: config } : undefined)
      first = false
    }
    source.close()
  }
  progress('copy', 0)
  await output.start()
  try {
    // Parallel sources respect muxer backpressure and preserve interleaving.
    await Promise.all([copyVideo(), ...sources.map(copyAudio)])
    await output.finalize()
  } catch (e) {
    if (output.state === 'started') await output.cancel().catch(() => {})
    throw e
  }
  progress('copy', 1)
  return verifyMovie(input, info, plan, parts.finish(), progress)
}
