import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { accepts, fileAccept, fileCountOK, searchTools } from '../src/core/catalog'
import { classifyAll, recommend } from '../src/core/recommend'
import { isoPolicy, videoSignature } from '../src/core/video/header'
import {
  assertPlan,
  clockTime,
  safeRange,
  validRange,
  videoLimits,
  type ExportPlan,
} from '../src/core/video/model'
import { inspectMovie, isIdr, isVideoFile, mediaInput } from '../src/core/video/inspect'
import { MovieParts } from '../src/core/video/parts'
import { remuxMovie } from '../src/core/video/remux'
import { sameBytes, verifyMovie } from '../src/core/video/verify'

const read = (name: string) => readFile('tests/media/' + name)
const fixture = async (name: string) =>
  new Blob([new Uint8Array(await read(name))], { type: 'video/mp4' })
const noop = () => {}
const clip: ExportPlan = { tool: 'trim', range: { start: 2, end: 4 }, mute: false }
const mute: ExportPlan = { tool: 'mute', range: { start: 0, end: 6 }, mute: true }
async function analyze(name: string) {
  const file = await fixture(name),
    input = mediaInput(file)
  try {
    return await inspectMovie(input, file, videoLimits(false), noop)
  } finally {
    input.dispose()
  }
}

describe('Video discovery and container checks', () => {
  it('finds all video and transcription actions by topic, keeps a single active video', () => {
    expect(searchTools('视频').map((tool) => tool.id)).toEqual([
      'cover',
      'mute',
      'trim',
      'video-compress',
      'gif',
      'extract',
      'video-convert',
      'transcribe',
    ])
    expect(searchTools('video').length).toBe(8)
    expect(searchTools('去声 mp4').map((t) => t.id)).toContain('mute')
    expect(accepts('trim', new File([], 'movie.MOV'))).toBe(true)
    expect(fileAccept('mute')).toContain('.webm')
    expect(fileCountOK('cover', 2)).toBe(false)
  })
  it('detects videos by signature ahead of wrong MIME and file names and keeps raw files for renaming', async () => {
    const bytes = new Uint8Array(await read('sync.mp4'))
    const raw = new File([bytes], 'wrong.pdf', { type: 'application/pdf' })
    const mixed = await classifyAll([
      raw,
      new File([bytes], 'wrong.txt'),
      new File(['text'], 'notes.txt'),
    ])
    expect(mixed.map((s) => s.kind)).toEqual(['video', 'video', 'text'])
    expect(mixed[0].file.type).toBe('video/mp4')
    expect(mixed[0].raw).toBe(raw)
    expect(recommend(mixed).primary.map((a) => a.item.id)).toEqual(['rename', 'duplicates'])
    expect(recommend(mixed.slice(0, 2)).primary.map((a) => a.item.id)).toEqual([
      'cover',
      'mute',
      'trim',
    ])
  })
  it('distinguishes AVIF, HEIF, M4A, MP4, MOV and WebM signatures', async () => {
    for (const name of ['avif', 'avis', 'heic', 'mif1', 'M4A ']) {
      expect(
        videoSignature(Buffer.from('\x00\x00\x00\x14ftyp' + name + '0000isom', 'latin1')),
      ).toBeUndefined()
    }
    expect(videoSignature((await read('sync.mp4')).subarray(0, 256))).toBe('MP4')
    expect(videoSignature((await read('portrait.mov')).subarray(0, 256))).toBe('MOV')
    expect(videoSignature((await read('sample.webm')).subarray(0, 256))).toBe('WebM')
    expect(videoSignature(new Uint8Array())).toBeUndefined()
  })
  it('rejects audio-only MP4 and corrupted files before export', async () => {
    expect(await isVideoFile(await fixture('audio.mp4'))).toBe(false)
    expect(await isVideoFile(new Blob(['invalid']))).toBe(false)
    expect(await isVideoFile(await fixture('sample.webm'))).toBe(true)
    await expect(analyze('audio.mp4')).rejects.toThrow('noVideo')
    await expect(isoPolicy(new Blob([Uint8Array.of(0, 0, 0, 50, 109, 111, 111, 118)]))).rejects.toThrow(
      'invalid',
    )
  })
  it('blocks protected sample entries before reading pictures', async () => {
    const sample = await read('sync.mp4')
    const pos = sample.indexOf('stsd') + 16
    expect(sample.toString('ascii', pos, pos + 4)).toBe('avc1')
    sample.write('encv', pos)
    await expect(isoPolicy(new Blob([new Uint8Array(sample)]))).rejects.toThrow('encrypted')
  })
  it('checks actual display orientation and every audio track', async () => {
    expect(await analyze('portrait.mov')).toMatchObject({
      container: 'MOV',
      width: 180,
      height: 320,
      rotation: 270,
      codec: 'avc',
      audio: ['aac', 'aac'],
    })
    expect(await analyze('sample.webm')).toMatchObject({
      container: 'WebM',
      audio: ['opus'],
      codec: 'vp9',
      copyIssue: 'codec',
    })
    expect(await analyze('hevc.mov')).toMatchObject({
      container: 'MOV',
      codec: 'hevc',
      copyIssue: 'codec',
    })
  })
  it('uses conservative limits before scanning oversize content', async () => {
    const file = await fixture('sync.mp4')
    const input = mediaInput(file)
    try {
      const limits = videoLimits(true)
      expect(limits.bytes).toBeLessThan(videoLimits(false).bytes)
      expect(
        (await inspectMovie(input, file, { ...limits, bytes: file.size - 1 }, noop)).copyIssue,
      ).toBe('tooLarge')
      expect(
        (await inspectMovie(input, file, { ...limits, bytes: file.size }, noop)).copyIssue,
      ).toBeUndefined()
      expect((await inspectMovie(input, file, { ...limits, pixels: 500 }, noop)).copyIssue).toBe(
        'pixels',
      )
    } finally {
      input.dispose()
    }
  })
})

describe('Exact time boundaries', () => {
  it('snaps both sides inward, including the last safe sample', () => {
    const keys = [0, 2, 4, 6]
    expect(safeRange({ start: 1.3, end: 5.2 }, keys)).toEqual({ start: 2, end: 4 })
    expect(safeRange({ start: 2, end: 6 }, keys)).toEqual({ start: 2, end: 6 })
    expect(safeRange({ start: 2.0001, end: 5.9999 }, keys)).toBeNull()
    expect(safeRange({ start: 1.1, end: 1.6 }, keys)).toBeNull()
    expect(safeRange({ start: 0.01, end: 6 }, [0, 6])).toBeNull()
  })
  it('never exports beyond a requested interval, including fractional timestamps', () => {
    const keys = [0, 1.001, 2.002, 3.003, 4.004, 5.005, 6.006]
    for (let x = 0; x < 63; x++)
      for (let y = x + 1; y < 64; y++) {
        const start = x / 10,
          end = y / 10,
          r = safeRange({ start, end }, keys)
        if (
          r &&
          (!(r.start >= start && r.end <= end && r.start < r.end) ||
            !keys.includes(r.start) ||
            !keys.includes(r.end))
        )
          throw Error('unsafe boundary')
      }
    expect(safeRange({ start: 1.00101, end: 4.00399 }, keys)).toEqual({ start: 2.002, end: 3.003 })
  })
  it('validates both typed fields, rejects NaN and handles clock rollover', () => {
    for (const [start, end] of [
      [-1, 2],
      [3, 3],
      [5, 2],
      [0, 6.001],
      [NaN, 5],
      [0, Infinity],
    ])
      expect(validRange({ start, end }, 6)).toBe(false)
    expect(clockTime(59.9999)).toBe('01:00.000')
    expect(clockTime(3692.32)).toBe('01:01:32.320')
    expect(clockTime(2, 0)).toBe('00:02')
  })
  it('requires an IDR picture and rejects broken NAL lengths or mixed slices', () => {
    expect(isIdr(Uint8Array.of(0, 0, 0, 2, 0x65, 10), 4)).toBe(true)
    expect(isIdr(Uint8Array.of(0, 2, 0x65, 10), 2)).toBe(true)
    expect(isIdr(Uint8Array.of(0, 3, 0x65, 10), 2)).toBe(false)
    expect(isIdr(Uint8Array.of(2, 0x65, 3, 2, 0x41, 3), 1)).toBe(false)
    expect(isIdr(Uint8Array.of(2, 0x41, 10), 1)).toBe(false)
    expect(isIdr(Uint8Array.of(2, 0x65, 10, 0), 1)).toBe(false)
  })
  it('detects ordered presentation times for B frames and variable frame rates', async () => {
    expect(await analyze('sync.mp4')).toMatchObject({
      boundaries: [0, 2, 4, 6],
      fps: 25,
      variable: false,
    })
    expect(await analyze('vfr.mp4')).toMatchObject({ boundaries: [0, 2, 4, 5.96], variable: true })
    expect(await analyze('black.mp4')).toMatchObject({ boundaries: [0, 6], audio: [] })
  })
  it('revalidates the submitted operation before starting a copy', async () => {
    const info = await analyze('sync.mp4')
    expect(() => assertPlan(info, { ...clip, range: { start: 1.3, end: 5.2 } })).toThrow('unsafe')
    expect(() => assertPlan(info, { ...mute, mute: false })).toThrow('unsafe')
    expect(() => assertPlan({ ...info, audio: [] }, mute)).toThrow('noAudio')
    expect(() => assertPlan({ ...info, audio: ['mp3'] }, clip)).toThrow('unsupportedAudio')
    expect(() => assertPlan({ ...info, audio: ['mp3'] }, { ...clip, mute: true })).not.toThrow()
    expect((await analyze('two-videos.mp4')).copyIssue).toBe('tracks')
    expect((await analyze('late-audio.mp4')).copyIssue).toBe('timeline')
  })
})
describe('Physical samples and verification', () => {
  it('streams chunked output with backward patches, refuses gaps and enforces its byte budget', async () => {
    const output = new MovieParts(8)
    output.write(0, Uint8Array.of(1, 2, 3, 4))
    output.write(4, Uint8Array.of(5, 6, 7, 8))
    output.write(3, Uint8Array.of(90, 91, 92))
    expect([...new Uint8Array(await output.finish().arrayBuffer())]).toEqual([
      1, 2, 3, 90, 91, 92, 7, 8,
    ])
    output.write(1, Uint8Array.of(2))
    expect(() => output.finish()).toThrow('verification')
    expect(() => output.write(8, Uint8Array.of(1))).toThrow('memory')
  })
  for (const [name, plan, expected] of [
    ['sync.mp4', mute, { audio: 0, packets: 150, duration: 6 }],
    ['sync.mp4', clip, { audio: 1, packets: 50, duration: 2 }],
    ['portrait.mov', mute, { audio: 0, packets: 150, height: 320, rotation: 270 }],
    ['portrait.mov', clip, { audio: 2, packets: 50, height: 320, rotation: 270 }],
    ['vfr.mp4', clip, { audio: 0, packets: 37, duration: 2 }],
  ] as const)
    it('verifies the output of ' + plan.tool + ' on ' + name, async () => {
      const file = await fixture(name),
        input = mediaInput(file)
      const stages = new Set<string>()
      try {
        const info = await inspectMovie(input, file, videoLimits(false), noop)
        const result = await remuxMovie(input, info, plan, (stage) => stages.add(stage))
        expect(result).toMatchObject(expected)
        expect(result.blob.size).toBeGreaterThan(0)
        expect(result.blob.type).toBe('video/mp4')
        expect([...stages]).toEqual(['copy', 'check'])
      } finally {
        input.dispose()
      }
    })
  it('refuses sound left in a mute result, a missing picture or omitted audio', async () => {
    const file = await fixture('sync.mp4'),
      input = mediaInput(file)
    try {
      const info = await inspectMovie(input, file, videoLimits(false), noop)
      await expect(verifyMovie(input, info, mute, file, noop)).rejects.toThrow('verification')
      await expect(verifyMovie(input, info, clip, await fixture('audio.mp4'), noop)).rejects.toThrow(
        'verification',
      )
      const result = await remuxMovie(input, info, { ...clip, mute: true }, noop)
      await expect(verifyMovie(input, info, clip, result.blob, noop)).rejects.toThrow('verification')
    } finally {
      input.dispose()
    }
  })
  it('refuses a silently altered byte and same-duration packets from a different interval', async () => {
    const file = await fixture('sync.mp4'),
      input = mediaInput(file)
    try {
      const info = await inspectMovie(input, file, videoLimits(false), noop)
      const result = await remuxMovie(input, info, clip, noop)
      const bytes = Buffer.from(await result.blob.arrayBuffer())
      const changed = new Uint8Array(bytes)
      changed[bytes.indexOf('mdat') + 1500] ^= 1
      expect(sameBytes(bytes, changed)).toBe(false)
      await expect(
        verifyMovie(input, info, clip, new Blob([changed], { type: 'video/mp4' }), noop),
      ).rejects.toThrow('verification')
      await expect(
        verifyMovie(input, info, { ...clip, range: { start: 0, end: 2 } }, result.blob, noop),
      ).rejects.toThrow('verification')
    } finally {
      input.dispose()
    }
  })
})
