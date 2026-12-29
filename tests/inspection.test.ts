import { describe, it, expect } from 'vitest'
import {
  criteria,
  encodingAfterLimit,
  review,
  readMarkers,
  sniff,
  validRequirements,
  type ImageFacts,
} from '../src/core/inspection'
import { newStep, parseFlow, validStep } from '../src/core/flow'
import { fileCountOK } from '../src/core/catalog'
import { classifyAll, recommend } from '../src/core/recommend'
import { taggedJpeg, legacySteps } from './fixtures'

const original: ImageFacts = {
  format: 'jpeg',
  width: 413,
  height: 579,
  bytes: 204800,
  metadata: 'clear',
  alpha: false,
  gps: false,
  exif: false,
}
const goal = { format: 'jpeg', width: 413, height: 579, maxBytes: 204800 } as const
const stub = Buffer.from([255, 216, 255, 218])
describe('Final requirements', () => {
  it('accepts exactly 204800 bytes and rejects one extra byte even if both round to 200 KB', () => {
    expect(review(original, goal, '照片.JPEG')).toEqual([])
    expect(review({ ...original, bytes: 204801 }, goal, '照片.jpg')).toEqual(['bytes'])
  })
  it('separates signature, extension, exact dimensions, bytes and metadata', () => {
    expect(
      review(
        { ...original, format: 'png', metadata: 'detected', bytes: 204801, height: 578 },
        { ...goal, removeMetadata: true },
        'image.jpg',
      ),
    ).toEqual(['format', 'dimensions', 'bytes', 'metadata', 'extension'])
    expect(review({ ...original, metadata: 'unknown' }, { removeMetadata: true })).toEqual(['metadata'])
    expect(review({ ...original, format: 'unknown' }, {})).toContain('unknown')
    expect(review(original, { width: 413 })).toEqual([])
    expect(review(original, { height: 413 })).toContain('dimensions')
  })
  it('keeps the old pipeline and infers a final limit even after re-encoding', () => {
    const old = { name: 'older', steps: legacySteps }
    const flow = parseFlow(old)
    expect(flow).toEqual(old)
    expect(encodingAfterLimit(flow.steps)).toBe(true)
    expect(criteria(flow)).toEqual({ maxBytes: 8192 })
    expect(encodingAfterLimit([flow.steps[0], newStep('rename')])).toBe(false)
    expect(review({ ...original, format: 'png', bytes: 70270 }, criteria(flow))).toEqual(['bytes'])
    expect(review({ ...original, bytes: 8142 }, criteria(flow))).toEqual([])
  })
  it('uses explicit requirements without changing the steps or dropping a strip request', () => {
    const steps = [newStep('strip'), ...legacySteps]
    const flow = parseFlow({ name: 'private', steps, requirements: { maxBytes: 8192, format: 'png' } })
    expect(criteria(flow)).toEqual({ maxBytes: 8192, format: 'png', removeMetadata: true })
    expect(review({ ...original, bytes: 8100 }, criteria(flow))).toEqual(['format'])
    expect(flow.steps).toEqual(steps)
    expect(parseFlow(JSON.parse(JSON.stringify(flow)))).toEqual(flow)
  })
  it('accepts old photo settings and round-trips an exact byte limit', () => {
    const step = newStep('photo')
    if (step.kind !== 'photo') throw Error()
    expect(criteria({ name: 'old', steps: [step] })).toEqual({
      format: 'jpeg',
      width: 295,
      height: 413,
      maxBytes: 204800,
    })
    Object.assign(step.value, { format: 'webp', strip: true, keep: true, bytes: 12121 })
    const flow = { name: 'custom', steps: [step] }
    expect(parseFlow(flow)).toEqual(flow)
    expect(criteria(flow)).toMatchObject({ format: 'webp', maxBytes: 12121, removeMetadata: true })
    step.value.bytes = 0
    expect(validStep(step)).toBe(false)
  })
  it('refuses malformed final requirements and unsupported units', () => {
    for (const v of [
      null,
      [],
      {},
      'PNG',
      { format: 'jpg' },
      { maxBytes: 0 },
      { maxBytes: 104857601 },
      { width: 1.01 },
      { height: 0 },
      { removeMetadata: 'yes' },
      { removeMetadata: false },
      { hook: 'x' },
    ]) {
      expect(validRequirements(v)).toBe(false)
      expect(() => parseFlow({ name: 'bad', steps: legacySteps, requirements: v })).toThrow('flow')
    }
    expect(validRequirements({ height: 1, maxBytes: 104857600, format: 'jpeg' })).toBe(true)
  })
})
describe('Image signatures and metadata', () => {
  it('reads GPS directory tags in either byte order without relying on type or suffix', async () => {
    for (const bigEndian of [true, false]) {
      const jpg = taggedJpeg(stub, bigEndian)
      const facts = await readMarkers(
        new File([new Uint8Array(jpg)], 'report.pdf', { type: 'application/pdf' }),
      )
      expect(facts).toEqual({
        format: 'jpeg',
        metadata: 'detected',
        gps: true,
        exif: true,
        alpha: false,
      })
    }
  })
  it('treats truncated data and unrecognized content as unverified', async () => {
    const bytes = Buffer.from([255, 216, 255, 225, 255, 255, 1])
    for (const body of [bytes, Buffer.from('not a photo'), Buffer.from('RIFF1234WEBP')]) {
      expect((await readMarkers(new Blob([body]))).metadata).toBe('unknown')
    }
    expect(sniff(Buffer.from('0000ftypavif'))).toBe('avif')
    expect(sniff(Buffer.from('BM00'))).toBe('bmp')
  })
  it('exposes alpha and detects metadata after a long PNG data chunk', async () => {
    function chunk(tag: string, data: Uint8Array) {
      const len = Buffer.alloc(4)
      len.writeUInt32BE(data.length)
      return Buffer.concat([len, Buffer.from(tag), data, Buffer.alloc(4)])
    }
    const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
    const header = Buffer.alloc(13)
    header[9] = 6
    const body = Buffer.concat([
      signature,
      chunk('IHDR', header),
      chunk('IDAT', Buffer.alloc(72000)),
      chunk('iTXt', Buffer.from('tag')),
      chunk('IEND', Buffer.alloc(0)),
    ])
    expect(await readMarkers(new Blob([body]))).toMatchObject({
      alpha: true,
      metadata: 'detected',
      format: 'png',
    })
  })
  it('handles WebP odd-length chunk padding, alpha and EXIF fields', async () => {
    const data = Buffer.concat([
      Buffer.from('RIFF1234WEBPVP8X'),
      Buffer.from([1, 0, 0, 0, 16, 0]),
      Buffer.from('EXIF'),
      Buffer.from([1, 0, 0, 0, 0, 0]),
    ])
    expect(await readMarkers(new Blob([data]))).toMatchObject({
      alpha: true,
      exif: true,
      metadata: 'detected',
      format: 'webp',
    })
  })
})
describe('File-aware suggestions', () => {
  it('respects the lower and upper bounds for each action', () => {
    expect(fileCountOK('duplicates', 1)).toBe(false)
    expect(fileCountOK('merge', 1)).toBe(false)
    expect(fileCountOK('split', 2)).toBe(false)
    expect(fileCountOK('rename', 500)).toBe(true)
    expect(fileCountOK('compress', 501)).toBe(false)
    expect(fileCountOK('photo', 0)).toBe(false)
  })
  it('puts only usable options first and gives signatures priority over extensions', async () => {
    const raw = new File([stub], 'image.pdf', { type: 'application/pdf' })
    const images = await classifyAll([raw])
    expect(images[0].raw).toBe(raw)
    expect(images[0].kind).toBe('image')
    expect(images[0].file.type).toBe('image/jpeg')
    const { primary, more } = recommend(images)
    expect(primary.map((m) => m.item.id)).toEqual(['photo', 'compress', 'resize'])
    expect(more.find((m) => m.item.id === 'duplicates')?.enabled).toBe(false)
    const pdf = await classifyAll([new File(['%PDF-1.4'], 'x.png')])
    expect(recommend(pdf).primary.map((m) => m.item.id)).toEqual(['split', 'ocr', 'rename'])
    expect(recommend([...pdf, ...images]).primary.map((m) => m.item.id)).toEqual([
      'rename',
      'duplicates',
    ])
  })
  it('suppresses unusable text actions on oversized documents', async () => {
    const files = await classifyAll([new File([new Uint8Array(512 * 1024 + 1)], 'large.txt')])
    expect(recommend(files).primary.map((m) => m.item.id)).toEqual(['rename'])
  })
})
