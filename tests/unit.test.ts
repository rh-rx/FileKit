import { describe, it, expect } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import { unzipSync, strFromU8 } from 'fflate'
import {
  safeName,
  newRename,
  renamed,
  renameAll,
  fileStem,
  formatSize,
  uniqueName,
} from '../src/core/files'
import { findDuplicates, packageZip } from '../src/core/batch'
import { clean, compare, stats } from '../src/core/text'
import { parsePages, createPdf, splitPdf, type PdfOptions } from '../src/core/pdf'
import { dimensions, cropArea } from '../src/core/images'
import { newStep, parseFlow, stepKinds, defaultFlows, validStep } from '../src/core/flow'
import { accepts, tools } from '../src/core/catalog'

const asFile = (contents: string, name = '样本.txt') => new File([contents], name)
const sample = [
  asFile('abc'),
  asFile('def'),
  asFile('abc', 'copy.bin'),
  asFile(''),
  asFile('', 'empty'),
  asFile('ABC'),
]
const ignore = () => {}
describe('Local file handling', () => {
  it('contains 22 unique tools and recognizes file groups', () => {
    expect(new Set(tools.map((t) => t.id)).size).toBe(22)
    expect(accepts('imgpdf', asFile('', 'test.JPeG'))).toBe(true)
    expect(accepts('merge', asFile('', 'pdf.jpg'))).toBe(false)
    expect(accepts('clean', asFile('', 'sample.csv'))).toBe(true)
    expect(accepts('rename', asFile('', 'unknown'))).toBe(true)
  })
  it('formats binary size units consistently', () => {
    expect([0, 1024, 1048576, 2 ** 30].map(formatSize)).toEqual(['0 B', '1 KB', '1 MB', '1 GB'])
  })
  it('sanitizes generated filenames without breaking dotfiles', () => {
    expect(safeName('../a/b:*?')).not.toMatch(/[/:*?]/)
    expect(safeName('CON.txt')).toBe('_CON.txt')
    expect(safeName('..')).toBe('file')
    expect(fileStem('.photos')).toBe('.photos')
    expect(fileStem('my.image.png')).toBe('my.image')
  })
  it('handles collisions across cases and disabled numbering', () => {
    const seen = new Set<string>()
    expect(['A.png', 'a.PNG', 'a.png'].map((x) => uniqueName(x, seen))).toEqual([
      'A.png',
      'a (2).PNG',
      'a (3).png',
    ])
    expect(renameAll(sample.slice(0, 2), { ...newRename(), mode: 'affix', suffix: '-x' })).toEqual([
      'File_样本-x.txt',
      'File_样本-x (2).txt',
    ])
  })
  it('supports digits and literal replacement with no regex substitution', () => {
    expect(renamed('abc.txt', newRename(), 2)).toBe('File_003.txt')
    expect(
      renamed('a..b.jpg', { ...newRename(), mode: 'replace', find: '.', replacement: '$1' }, 0),
    ).toBe('a$1$1b.jpg')
  })
  it('identifies repeated content across extensions, not equal size', async () => {
    const groups = await findDuplicates(sample, ignore)
    expect(groups).toEqual([
      [0, 2],
      [3, 4],
    ])
  })
  it('exports Unicode ZIP entries without losing same-named files', async () => {
    const output = await packageZip(sample.slice(0, 2).map((blob) => ({ name: blob.name, blob })))
    const content = unzipSync(new Uint8Array(await output.blob.arrayBuffer()))
    expect(strFromU8(content['样本.txt'])).toBe('abc')
    expect(strFromU8(content['样本 (2).txt'])).toBe('def')
  })
})
describe('Image settings and workflows', () => {
  it('scales with the correct aspect ratio, including small results', () => {
    const r = { width: 128, height: 400, percent: 25 }
    expect(dimensions(600, 300, { ...r, mode: 'width' })).toEqual([128, 64])
    expect(dimensions(600, 300, { ...r, mode: 'height' })).toEqual([800, 400])
    expect(dimensions(1, 600, { ...r, mode: 'percent' })).toEqual([1, 150])
    expect(dimensions(600, 300, { ...r, mode: 'exact' })).toEqual([128, 400])
  })
  it('matches crop preview to ID photo coordinates', () => {
    const p = { width: 300, height: 400, x: 50, y: 50, kb: 200, zoom: 100 }
    expect(cropArea(600, 400, p)).toEqual({ x: 150, y: 0, width: 300, height: 400 })
    expect(cropArea(600, 400, { ...p, x: 100, y: 0, zoom: 200 })).toEqual({
      x: 450,
      y: 0,
      width: 150,
      height: 200,
    })
  })
  it('accepts built-in recipes and discards unknown properties', () => {
    expect(stepKinds.map(newStep).every(validStep)).toBe(true)
    for (const f of defaultFlows()) expect(parseFlow({ ...f, extra: 1 })).toEqual(f)
    const flow = parseFlow({ name: 'demo', steps: [{ kind: 'strip', value: { extra: 'abc' } }] })
    expect(flow.steps[0].value).toEqual({})
  })
  it('rejects malformed operations and invalid settings', () => {
    for (const op of [
      null,
      {},
      { kind: 'unknown', value: {} },
      { kind: 'convert', value: { format: 'exe', quality: 92 } },
      { kind: 'photo', value: { width: 0 } },
    ]) {
      expect(() => parseFlow({ name: 'No', steps: [op] })).toThrow()
    }
    expect(() => parseFlow({ name: 'Bad', steps: Array(13).fill(newStep('strip')) })).toThrow()
  })
})
describe('PDF processing', () => {
  const config: PdfOptions = {
    name: 'final.PDF',
    paper: 'auto',
    margin: 0,
    split: 'pages',
    ranges: '',
    groupSize: 2,
  }
  async function pdf(widths: number[]) {
    const doc = await PDFDocument.create()
    for (const w of widths) doc.addPage([w, 500])
    return new File([new Uint8Array(await doc.save())], 'test.pdf')
  }
  const widths = async (blob: Blob) =>
    (await PDFDocument.load(await blob.arrayBuffer())).getPages().map((page) => page.getWidth())
  it('parses ordered ranges and rejects impossible or empty pages', () => {
    expect(parsePages('3,1-2， 1', 3)).toEqual([2, 0, 1, 0])
    for (const input of ['', '0', '-1', '1,', '1-4', '3-1', 'a', 'Infinity', '2.5'])
      expect(() => parsePages(input, 3)).toThrow('range')
  })
  it('merges documents in the chosen order', async () => {
    const out = await createPdf('merge', [await pdf([150, 230]), await pdf([190])], config, ignore)
    expect(out.name).toBe('final.pdf')
    expect(await widths(out.blob)).toEqual([150, 230, 190])
  })
  it('splits by page, group size and custom ordering', async () => {
    const file = await pdf([300, 100, 200])
    expect((await splitPdf(file, config, ignore)).length).toBe(3)
    const groups = await splitPdf(file, { ...config, split: 'groups' }, ignore)
    expect(await Promise.all(groups.map((result) => widths(result.blob)))).toEqual([[300, 100], [200]])
    const range = await splitPdf(file, { ...config, split: 'range', ranges: '3,1' }, ignore)
    expect(await widths(range[0].blob)).toEqual([200, 300])
  })
  it('fails safely for invalid PDFs', async () => {
    await expect(splitPdf(asFile('text', 'test.pdf'), config, ignore)).rejects.toThrow('pdf')
  })
})
describe('Text', () => {
  it('cleans and counts Chinese text on all line endings', () => {
    const text = ' 你好  \r\n\t你好\r\nA\t B\n   '
    expect(clean(text, { trim: true, spaces: true, empty: true, unique: true, join: false })).toBe(
      '你好\nA B',
    )
    expect(stats('📁好')).toEqual({ chars: 2, lines: 1 })
  })
  it('shows added and removed lines', () => {
    const changes = compare('你\n好', '你\n早')!
    expect(changes.filter((c) => c.added).map((c) => c.value)).toEqual(['早'])
    expect(changes.filter((c) => c.removed).map((c) => c.value)).toEqual(['好'])
  })
})
