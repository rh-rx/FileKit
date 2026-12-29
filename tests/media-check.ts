// Optional independent verifier. Normal browser checks need only Node + Chromium.
import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { expect } from '@playwright/test'

export const canProbe = ['ffprobe', 'ffmpeg'].every(
  (name) => spawnSync(name, ['-version'], { stdio: 'ignore' }).status === 0,
)

interface Packet {
  stream_index: number
  pts_time: string
  duration_time: string
  pos: string
  size: string
  flags: string
}
interface Stream {
  index: number
  codec_name: string
  codec_type: string
  start_time: string
  duration: string
  nb_frames: string
}
function probe(path: string) {
  const raw = execFileSync(
    'ffprobe',
    [
      '-v',
      'error',
      '-show_entries',
      'stream=index,codec_name,codec_type,start_time,duration,nb_frames:packet=stream_index,pts_time,duration_time,pos,size,flags',
      '-of',
      'json',
      path,
    ],
    { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 },
  )
  const data = JSON.parse(raw) as { streams: Stream[]; packets: Packet[] }
  const bytes = readFileSync(path)
  return {
    streams: data.streams,
    packets: (index: number) =>
      data.packets
        .filter((p) => p.stream_index === index)
        .map((p) => ({
          time: Number(p.pts_time),
          end: Number(p.pts_time) + Number(p.duration_time),
          key: p.flags.includes('K'),
          data: bytes.subarray(+p.pos, +p.pos + Number(p.size)),
        })),
  }
}
function decode(path: string, ...args: string[]) {
  return execFileSync('ffmpeg', [
    '-v',
    'error',
    '-xerror',
    '-threads',
    '1',
    '-filter_threads',
    '1',
    '-i',
    path,
    ...args,
    'pipe:1',
  ])
}
export function checkRemux(
  original: string,
  output: string,
  start: number,
  end: number,
  mute: boolean,
) {
  const a = probe(original),
    b = probe(output)
  const kept = a.streams.filter((s) => s.codec_type === 'video' || (!mute && s.codec_type === 'audio'))
  expect(b.streams.map((s) => s.codec_name)).toEqual(kept.map((s) => s.codec_name))
  expect(b.streams[0].codec_type).toBe('video')
  for (const [idx, track] of kept.entries()) {
    const source = a
      .packets(track.index)
      .filter((p) => p.time >= start - 0.000002 && p.end <= end + 0.000002)
    const actual = b.packets(b.streams[idx].index)
    expect(actual.length).toBe(source.length)
    expect(actual.length).toBeGreaterThan(0)
    expect(actual[0].key).toBe(true)
    if (track.codec_type === 'video') {
      expect(actual[0].time).toBe(0)
      expect(+b.streams[idx].duration).toBeCloseTo(end - start, 4)
    }
    const bad = actual.findIndex(
      (p, i) =>
        !p.data.equals(source[i].data) ||
        Math.abs(p.time + start - source[i].time) > 0.00011 ||
        p.time < 0 ||
        p.end > end - start + 0.00011,
    )
    expect(bad, 'first unexpected packet, or -1 for exact samples').toBe(-1)
  }
  decode(output, '-map', '0', '-f', 'null')
}
export function pulseOffsets(path: string) {
  const white = decode(
    path,
    '-map',
    '0:v:0',
    '-vf',
    'crop=32:32:16:16,format=gray,scale=1:1',
    '-fps_mode',
    'passthrough',
    '-f',
    'rawvideo',
  )
  const pcm = decode(
    path,
    '-map',
    '0:a:0',
    '-af',
    'aresample=async=1:first_pts=0',
    '-ar',
    '48000',
    '-ac',
    '1',
    '-f',
    's16le',
  )
  expect(white.length).toBe(50)
  return [0, 1].map((n) => {
    const flash = white.findIndex((v, i) => v > 220 && i >= n * 25)
    let pulse = n * 48000
    while (pulse < pcm.length / 2 && Math.abs(pcm.readInt16LE(pulse * 2)) < 1500) pulse++
    expect(flash / 25).toBeCloseTo(n + 0.52, 3)
    expect(pulse / 48000).toBeCloseTo(n + 0.5, 2)
    return Math.abs(flash / 25 - pulse / 48000)
  })
}
