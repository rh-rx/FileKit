import { PDFDocument } from 'pdf-lib'
import type { ResultFile } from './files'
import { fileStem } from './files'
import { runSteps } from './images'
export type PdfOptions = {
  name: string
  paper: 'auto' | 'a4' | 'landscape'
  margin: number
  split: 'pages' | 'range' | 'groups'
  ranges: string
  groupSize: number
}
export function parsePages(ranges: string, count: number) {
  const result: number[] = []
  for (const part of ranges.replace(/，/g, ',').split(',')) {
    const match = part.trim().match(/^(\d+)(?:\s*[-–]\s*(\d+))?$/)
    if (!match) throw new Error('range')
    const start = Number(match[1]),
      end = Number(match[2] ?? start)
    if (start < 1 || end > count || end < start || result.length + end - start + 1 > 5000)
      throw new Error('range')
    for (let n = start; n <= end; n++) result.push(n - 1)
  }
  return result
}
async function readPdf(file: File) {
  try {
    const doc = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false })
    if (!doc.getPageCount()) throw new Error()
    return doc
  } catch (e) {
    throw new Error(
      e instanceof Error && e.message.toLowerCase().includes('encrypted') ? 'encrypted' : 'pdf',
    )
  }
}
async function save(doc: PDFDocument, name: string): Promise<ResultFile> {
  const bytes = await doc.save()
  return {
    name: name.replace(/\.pdf$/i, '') + '.pdf',
    blob: new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }),
  }
}
export async function createPdf(
  kind: 'imgpdf' | 'merge',
  files: File[],
  config: PdfOptions,
  progress: (n: number) => void,
) {
  const next = await PDFDocument.create()
  for (const [index, file] of files.entries()) {
    if (kind === 'merge') {
      const src = await readPdf(file)
      const pages = await next.copyPages(src, src.getPageIndices())
      for (const page of pages) next.addPage(page)
    } else {
      const flat = await runSteps(
        file,
        [{ kind: 'convert', value: { format: 'jpeg', quality: 95 } }],
        0,
      )
      const image = await next.embedJpg(await flat.blob.arrayBuffer())
      const m = (config.margin * 72) / 25.4
      const scale = Math.min(0.75, (14400 - 2 * m) / Math.max(image.width, image.height))
      const [w, h] =
        config.paper === 'auto'
          ? [image.width * scale + 2 * m, image.height * scale + 2 * m]
          : config.paper === 'a4'
            ? [595.28, 841.89]
            : [841.89, 595.28]
      const s = image.scaleToFit(w - 2 * m, h - 2 * m)
      next.addPage([w, h]).drawImage(image, { x: (w - s.width) / 2, y: (h - s.height) / 2, ...s })
    }
    progress((index + 1) / (files.length + 1))
  }
  return save(next, config.name.trim() || 'FileKit')
}
export async function splitPdf(file: File, config: PdfOptions, progress: (n: number) => void) {
  const src = await readPdf(file)
  const results: ResultFile[] = []
  const count = src.getPageCount()
  const indices = config.split === 'range' ? parsePages(config.ranges, count) : src.getPageIndices()
  const step =
    config.split === 'range' ? indices.length : config.split === 'pages' ? 1 : config.groupSize
  if (!Number.isInteger(step) || step < 1 || Math.ceil(indices.length / step) > 500)
    throw new Error('pages')
  for (let i = 0; i < indices.length; i += step) {
    const out = await PDFDocument.create()
    const group = indices.slice(i, i + step)
    for (const page of await out.copyPages(src, group)) out.addPage(page)
    const name =
      config.split === 'range'
        ? 'extract'
        : String(i + 1).padStart(3, '0') + (group.length > 1 ? '-' + (i + group.length) : '')
    results.push(await save(out, fileStem(file.name) + '_' + name))
    progress((i + group.length) / indices.length)
  }
  return results
}
