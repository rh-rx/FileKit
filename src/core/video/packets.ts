import { EncodedPacketSink, type InputTrack } from 'mediabunny'
import { TIME_EPSILON } from './inspect'
import { VideoError, type Span } from './model'

// Filter the physical samples themselves. No hidden lead-in, edit lists or
// player-only cropping. Keep PTS in a common time base, including AAC offsets.
export async function* selectedPackets(track: InputTrack, range: Span) {
  const video = track.isVideoTrack()
  const sink = new EncodedPacketSink(track)
  let count = 0,
    maxEnd = 0
  for await (const p of sink.packets()) {
    if (!Number.isFinite(p.timestamp + p.duration) || !p.byteLength || p.duration <= 0)
      throw new VideoError('timeline')
    const end = p.timestamp + p.duration
    if (p.timestamp < range.start - TIME_EPSILON || end > range.end + TIME_EPSILON) {
      if (video && p.timestamp < range.end - TIME_EPSILON && end > range.start + TIME_EPSILON)
        throw new VideoError('unsafe')
      continue
    }
    const time = Math.max(0, p.timestamp - range.start)
    if (!count && video && (p.type !== 'key' || time > TIME_EPSILON)) throw new VideoError('unsafe')
    if (!video && (count ? Math.abs(time - maxEnd) > 0.002 : time > 0.05)) throw new VideoError('sync')
    if (++count > 500000) throw new VideoError('tooLarge')
    maxEnd = Math.max(maxEnd, time + p.duration)
    yield p.clone({ timestamp: time })
  }
  if (!count || Math.abs(range.end - range.start - maxEnd) > (video ? TIME_EPSILON : 0.05))
    throw new VideoError(video ? 'unsafe' : 'sync')
}
