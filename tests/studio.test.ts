import { describe, it, expect } from 'vitest'
import { readFile } from 'node:fs/promises'
import { tools, studioTools, isStudio, accepts, maxFiles } from '../src/core/catalog'
import { recommend, classifyAll } from '../src/core/recommend'
import { mediaKind } from '../src/core/video/inspect'
import {
  options,
  byteLimit,
  budget,
  retryRate,
  dimensions,
  inRange,
  gifFrames,
} from '../src/core/studio/model'
import {
  correctCues,
  subtitles,
  timestamp,
  pronunciation,
  phrases,
  joinPcm,
} from '../src/core/speech/words'
import { pageNumbers, cleanOcr, grid, mergeLines, validLayer } from '../src/core/document/pages'
import { manifests, authentic } from '../src/core/packs'

describe('1.3 discovery', () => {
  it('has seven single-source tools with unique routes', () => {
    expect(tools.filter((t) => isStudio(t.id))).toHaveLength(7)
    expect(studioTools.every((t) => maxFiles(t) === 1)).toBe(true)
    expect(accepts('transcribe', new File([], '会 议.M4A'))).toBe(true)
    expect(accepts('tts', new File([], 'note.TXT'))).toBe(true)
    expect(accepts('ocr', new File([], 'draft.pdf'))).toBe(true)
  })
  it('rechecks an audio-only MP4 separately from video', async () => {
    expect(await mediaKind(new Blob([new Uint8Array(await readFile('tests/media/audio.mp4'))]))).toBe(
      'audio',
    )
    const selected = await classifyAll([
      new File([new Uint8Array(await readFile('tests/media/quiet.wav'))], 'wrong.png'),
    ])
    expect(selected[0].kind).toBe('audio')
    expect(recommend(selected).primary.map((t) => t.item.id)).toEqual([
      'transcribe',
      'extract',
      'rename',
    ])
  })
  it('text recommendations include local TTS and PDF recommendations include editable Word', async () => {
    const text = await classifyAll([new File(['text'], 'memo.txt')])
    expect(recommend(text).primary.map((i) => i.item.id)).toContain('tts')
    const pdf = await classifyAll([new File(['%PDF-1.4'], 'memo.txt')])
    expect(recommend(pdf).primary.map((i) => i.item.id)).toContain('ocr')
  })
})
describe('Size limits and timeline', () => {
  const o = options('video-compress')
  it('keeps exact decimal, binary and integer byte limits', () => {
    expect(byteLimit(o)).toBe(2000000)
    expect(byteLimit({ ...o, unit: 'MiB' })).toBe(2097152)
    expect(byteLimit({ target: 1999999, unit: 'B' })).toBe(1999999)
    expect(byteLimit({ target: 5.6, unit: 'B' })).toBe(0)
    for (const target of [NaN, 0, -2, Infinity]) expect(byteLimit({ target, unit: 'MB' })).toBe(0)
  })
  it('subtracts actual audio bytes and reserves 5% before video encoding', () => {
    const a = {
      number: 1,
      rate: 48000,
      language: 'und',
      channels: 1,
      start: 0,
      duration: 15,
      codec: 'aac',
      bytes: 180000,
      decodable: true,
    }
    const meta = { audio: [a], duration: 15 }
    expect(budget(meta, o)).toMatchObject({ rate: 917333, sound: 180000, total: 2000000 })
    expect(budget(meta, { ...o, mute: true }).sound).toBe(0)
    expect(budget({ ...meta, audio: [a, a] }, o).sound).toBe(360000)
    expect(budget(meta, { ...o, target: 0.1 }).rate).toBeLessThan(0)
  })
  it('retries on one byte too many based on actual payload and never double-counts overhead', () => {
    expect(retryRate(1000000, 2000000, 1750000, 2000000)).toBe(0)
    expect(retryRate(1000000, 2000001, 1750000, 2000000)).toBeLessThan(940000)
    expect(retryRate(1000000, 2500000, 100000, 2000000)).toBe(0)
  })
  it('never silently changes dimensions or enlarges input', () => {
    expect(dimensions({ width: 720, height: 1280 }, o)).toEqual({ width: 720, height: 1280 })
    expect(dimensions({ width: 720, height: 1280 }, { ...o, shortSide: 480 })).toEqual({
      width: 480,
      height: 854,
    })
    expect(dimensions({ width: 200, height: 100 }, options('gif'))).toEqual({ width: 200, height: 100 })
  })
  it('uses cumulative hundredths so 15 fps does not drift over 10 seconds', () => {
    const frames = gifFrames({ ...options('gif'), start: 1, end: 11, fps: 15 })
    expect(frames).toHaveLength(150)
    expect(frames[0].at).toBe(1)
    expect(frames.at(-1)!.at).toBeLessThan(11)
    expect(frames.reduce((n, f) => n + f.delay, 0)).toBe(10000)
    expect(frames.every((f) => f.delay === 60 || f.delay === 70)).toBe(true)
  })
  it('rejects negative, oversized and inverted selections', () => {
    expect(inRange({ start: 0, end: 2 }, 2)).toBe(true)
    for (const [start, end] of [
      [-1, 1],
      [2, 1],
      [0, 4],
      [0, 0],
      [NaN, 1],
    ])
      expect(inRange({ start, end }, 3)).toBe(false)
    expect(() => gifFrames({ ...options('gif'), end: 10.1 })).toThrow('range')
  })
})
describe('Subtitle and narration integrity', () => {
  const cues = [
    { start: 510, end: 2222, text: '金额 1,280 元。' },
    { start: 3123, end: 4510, text: 'Check <ID> & total.' },
  ]
  it('uses real segment offsets for SRT, VTT, and TXT', () => {
    expect(subtitles(cues, 'srt')).toContain('1\n00:00:00,510 --> 00:00:02,222')
    expect(subtitles(cues, 'vtt')).toMatch(/^WEBVTT\n\n00:00:00\.510/)
    expect(subtitles(cues, 'vtt')).toContain('&lt;ID&gt; &amp;')
    expect(subtitles(cues, 'txt', true, 510)).toContain('[00:00:00.000] 金额')
    expect(timestamp(3600150)).toBe('01:00:00.150')
  })
  it('prevents overlap, blank captions and time overflow', () => {
    expect(correctCues(cues, 4510)).toBe(true)
    expect(correctCues(cues, 4509)).toBe(false)
    expect(correctCues([cues[1], cues[0]], 6000)).toBe(false)
    expect(() => subtitles([{ ...cues[0], text: ' ' }], 'srt')).toThrow('cues')
  })
  it('formats years, IDs, amounts, and decimals without mutating the script', () => {
    const line = '2026年 编号 0012 金额 1,280.50 元，优惠10%'
    expect(pronunciation(line)).toContain('二零二六年 编号 零零一二 金额 一千二百八十点五零 元')
    expect(pronunciation(line)).toContain('百分之十')
    expect(line).toContain('0012')
    expect(pronunciation('1008元')).toBe('一千零八元')
  })
  it('speaks dates, currency signs and tens within a larger number unambiguously', () => {
    expect(pronunciation('2026-01-09，￥110.50 元。')).toBe('二零二六年一月九日,一百一十点五零元。')
    expect(pronunciation('2026 年 11 月 10 日')).toBe('二零二六 年 十一 月 十 日')
    expect(pronunciation('1010个，1000000元，电话 13012345678')).toBe(
      '一千零一十个,一百万元,电话 一三零一二三四五六七八',
    )
  })
  it('cuts long inputs at bounded lengths, rejects silence and non-finite samples', () => {
    expect(phrases('第一段。第二段！\n第三段')).toHaveLength(3)
    expect(phrases('x'.repeat(199)).every((s) => s.length <= 88)).toBe(true)
    expect(phrases('  \n ... ')).toEqual([])
    expect(() => joinPcm([new Float32Array(999)], 200)).toThrow('speech')
    expect(() => joinPcm([new Float32Array(999).fill(NaN)], 0)).toThrow('speech')
  })
  it('preserves segment order, fades edges, inserts the requested gap and avoids clipping', () => {
    const sample = joinPcm([new Float32Array(1600).fill(1.7), new Float32Array(1600).fill(-0.7)], 100)
    expect(sample).toHaveLength(4800)
    expect(sample[0]).toBe(0)
    expect(Math.max(...sample)).toBeLessThan(1)
    expect(sample[2000]).toBe(0)
    expect(sample[4012]).toBeCloseTo(-0.7)
    expect(sample.at(-1)).toBeCloseTo(0)
  })
})
describe('OCR and trusted optional packs', () => {
  it('respects explicit page order, removes duplicate page numbers and enforces a bounded batch', () => {
    expect(pageNumbers('2, 1-2, 4', 4)).toEqual([2, 1, 4])
    expect(() => pageNumbers('5', 4)).toThrow('range')
    expect(() => pageNumbers('', 220)).toThrow('pages')
  })
  it('preserves English words, serial numbers, separators and decimal punctuation', () => {
    expect(cleanOcr('申 请 编 号 FK-1307\nFileKit Test 1,280.50 元 。')).toBe(
      '申请编号 FK-1307\nFileKit Test 1,280.50 元。',
    )
    expect(validLayer('bad\ufffd\ufffd\ufffd')).toBe(false)
    expect(validLayer('保留文字')).toBe(true)
  })
  it('merges by position, retaining repeated headings at different coordinates', () => {
    const row = { x: 3, y: 12, width: 110, height: 22, text: '申 请 书' }
    expect(
      mergeLines(
        [row],
        [
          { ...row, text: '申请书' },
          { ...row, y: 103 },
        ],
      ),
    ).toHaveLength(2)
    expect(grid('姓名 | 金额\n小张 | 1,280.50')).toEqual([
      ['姓名', '金额'],
      ['小张', '1,280.50'],
    ])
    expect(grid('A|B\nC')).toBeNull()
  })
  it('accounts for every byte and uses bounded, independently hashed chunks', () => {
    for (const pack of Object.values(manifests)) {
      expect(pack.chunks.reduce((n, p) => n + p.length, 0)).toBe(pack.size)
      expect(pack.parts.reduce((n, p) => n + p.length, 0)).toBe(pack.size)
      expect(
        pack.chunks.every(
          (p) => p.length > 0 && p.length <= 8 * 1024 ** 2 && /^[0-9a-f]{64}$/.test(p.sha),
        ),
      ).toBe(true)
    }
  })
  it('rejects truncated and same-length damaged data', async () => {
    const part = { length: 3, sha: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad' }
    expect(await authentic(new Blob(['abc']), part)).toBe(true)
    expect(await authentic(new Blob(['ab']), part)).toBe(false)
    expect(await authentic(new Blob(['axc']), part)).toBe(false)
  })
})
