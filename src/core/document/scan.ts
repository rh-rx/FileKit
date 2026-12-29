import { unzipSync } from 'fflate'
import { createWorker, PSM, OEM, type Worker as Reader } from 'tesseract.js'
import { readPack } from '../packs'
import {
  cleanOcr,
  validLayer,
  mergeLines,
  grid,
  type Line,
  type PageNote,
  type ScanConfig,
} from './pages'
import type { PDFPageProxy } from 'pdfjs-dist'

type View = ReturnType<PDFPageProxy['getViewport']>
async function originalLines(page: PDFPageProxy, view: View) {
  const layer = await page.getTextContent()
  const rows: Line[] = []
  let previous: Line | undefined
  for (const item of layer.items) {
    if (!('str' in item)) continue
    const [x, y] = view.convertToViewportPoint(item.transform[4], item.transform[5])
    const height = Math.max(1, item.height * view.scale),
      width = item.width * view.scale
    if (item.str.trim() && Number.isFinite(x + y)) {
      const top = y - height
      if (previous && Math.abs(previous.y - top) < Math.max(2, height / 3) && x >= previous.x) {
        const gap = x - previous.width - previous.x
        previous.text += (gap > height * 2 ? '\t' : gap > height * 0.12 ? ' ' : '') + item.str
        previous.width = Math.max(previous.width, x + width - previous.x)
      } else {
        previous = { x, y: top, width, height, text: item.str }
        rows.push(previous)
      }
    }
    if (item.hasEOL) previous = undefined
  }
  return rows.filter((row) => validLayer(row.text))
}
async function thumbnail(canvas: HTMLCanvasElement) {
  const image = document.createElement('canvas')
  const k = Math.min(1, 1350 / Math.max(canvas.width, canvas.height))
  image.width = Math.ceil(canvas.width * k)
  image.height = Math.ceil(canvas.height * k)
  image.getContext('2d')!.drawImage(canvas, 0, 0, image.width, image.height)
  try {
    return await new Promise<Blob | undefined>((resolve) =>
      image.toBlob((blob) => resolve(blob ?? undefined), 'image/jpeg', 0.84),
    )
  } finally {
    image.width = image.height = 0
  }
}
function wait<T>(promise: Promise<T>, signal: AbortSignal, timeout = 120000): Promise<T> {
  return new Promise((ok, fail) => {
    const abort = () => fail(Error('canceled'))
    const timer = setTimeout(() => fail(Error('timeout')), timeout)
    if (signal.aborted) abort()
    signal.addEventListener('abort', abort, { once: true })
    promise.then(ok, fail).finally(() => {
      clearTimeout(timer)
      signal.removeEventListener('abort', abort)
    })
  })
}
export async function scanPdf(
  file: File,
  pages: number[],
  opts: ScanConfig,
  signal: AbortSignal,
  report: (page: number, fraction: number) => void,
  onPage: (p: PageNote) => void,
) {
  const pack = await readPack('ocr', signal)
  const urls: string[] = []
  let engine: Reader | undefined,
    port: Worker | undefined,
    task: import('pdfjs-dist').PDFDocumentLoadingTask | undefined
  let worker: import('pdfjs-dist').PDFWorker | undefined
  const url = (...parts: BlobPart[]) => {
    const src = URL.createObjectURL(new Blob(parts, { type: 'text/javascript' }))
    urls.push(src)
    return src
  }
  const close = () => {
    if (engine) void engine.terminate()
    engine = undefined
    port?.terminate()
    port = undefined
  }
  signal.addEventListener('abort', close, { once: true })
  try {
    const src = url(await pack.bytes('pdf'))
    const pdf: typeof import('pdfjs-dist') = await import(/* @vite-ignore */ src)
    const resources = unzipSync(new Uint8Array(await pack.bytes('resources')))
    class LocalResources {
      async fetch({ filename }: { filename: string }) {
        if (!Object.hasOwn(resources, filename)) throw Error('Resource unavailable')
        return resources[filename].slice()
      }
    }
    port = new Worker(url(await pack.bytes('pdfWorker')), { type: 'module' })
    worker = pdf.PDFWorker.create({ port })
    const bytes = new Uint8Array(await file.arrayBuffer())
    signal.throwIfAborted()
    task = pdf.getDocument({
      data: bytes,
      worker,
      useWorkerFetch: false,
      BinaryDataFactory: LocalResources,
      disableFontFace: true,
      useSystemFonts: true,
      stopAtErrors: true,
      maxImageSize: 48_000_000,
      canvasMaxAreaInBytes: 64000000,
    })
    const book = await wait(task.promise, signal, 30000)
    let current = 0
    async function reader() {
      if (engine) return engine
      const langs = opts.language === 'both' ? ['chi_sim', 'eng'] : [opts.language]
      const data = await Promise.all(
        langs.map(async (code) => ({ code, data: new Uint8Array(await pack.bytes(code)) })),
      )
      // Tesseract.js 7.0.0 accepts {code,data} during loadLanguage but incorrectly
      // stringifies data in initialize. At that step only, pass the installed IDs.
      const adapt =
        "self.addEventListener('message',({data})=>{if(data.action==='initialize'&&Array.isArray(data.payload.langs))data.payload.langs=data.payload.langs.map(l=>l.code||l)})"
      const script = url(adapt, ';\n', await pack.bytes('core'), '\n;\n', await pack.bytes('worker'))
      const started = createWorker(data, OEM.LSTM_ONLY, {
        workerPath: script,
        workerBlobURL: false,
        cacheMethod: 'none',
        gzip: true,
        logger: (event) => {
          if (event.status === 'recognizing text') report(current, 0.25 + 0.73 * event.progress)
        },
        errorHandler: () => {},
      })
      started
        .then((w) => {
          if (signal.aborted) void w.terminate()
        })
        .catch(() => {})
      engine = await wait(started, signal, 30000)
      await wait(
        engine.setParameters({
          tessedit_pageseg_mode: opts.mode === 'columns' ? PSM.AUTO : PSM.SINGLE_BLOCK,
          user_defined_dpi: '220',
        }),
        signal,
      )
      return engine
    }
    for (const number of pages) {
      current = number
      signal.throwIfAborted()
      report(number, 0.01)
      let page: PDFPageProxy | undefined, preview: Blob | undefined
      const canvas = document.createElement('canvas')
      try {
        page = await wait(book.getPage(number), signal)
        const rotation = (page.rotate + (opts.mode === 'text' ? 0 : opts.rotation)) % 360
        const base = page.getViewport({ scale: 1, rotation })
        const scale = Math.min(
          3.1,
          Math.sqrt(9000000 / (base.width * base.height)),
          5500 / Math.max(base.width, base.height),
        )
        const view = page.getViewport({ scale, rotation })
        canvas.width = Math.max(1, Math.floor(view.width))
        canvas.height = Math.max(1, Math.floor(view.height))
        const ctx = canvas.getContext('2d', { willReadFrequently: true })!
        const job = page.render({ canvas, canvasContext: ctx, viewport: view, background: '#ffffff' })
        const cancel = () => job.cancel()
        signal.addEventListener('abort', cancel, { once: true })
        try {
          await wait(job.promise, signal)
        } finally {
          signal.removeEventListener('abort', cancel)
        }
        preview = await thumbnail(canvas)
        report(number, 0.18)
        const native =
          opts.mode === 'scan' ||
          opts.mode === 'columns' ||
          opts.crop ||
          (opts.rotation && opts.mode !== 'text')
            ? []
            : await originalLines(page, view)
        const mixed =
          !!native.length &&
          opts.mode === 'auto' &&
          (await page.getOperatorList()).fnArray.some((n) =>
            [
              pdf.OPS.paintImageXObject,
              pdf.OPS.paintInlineImageXObject,
              pdf.OPS.paintImageXObjectRepeat,
            ].includes(n),
          )
        const scan = opts.mode !== 'text' && (!native.length || mixed)
        let lines: Line[] = native,
          score: number | undefined
        if (scan) {
          if (mixed) {
            ctx.fillStyle = '#fff'
            for (const line of native)
              ctx.fillRect(line.x - 2, line.y - 2, line.width + 4, line.height * 1.35 + 2)
          }
          const ocr = await reader()
          const crop = opts.crop
          const rectangle = crop
            ? {
                left: Math.floor(crop.left * canvas.width),
                top: Math.floor(crop.top * canvas.height),
                width: Math.floor(crop.width * canvas.width),
                height: Math.floor(crop.height * canvas.height),
              }
            : undefined
          const result = await wait(
            ocr.recognize(
              canvas,
              { rotateAuto: opts.deskew, ...(rectangle ? { rectangle } : {}) },
              { text: true, blocks: true },
            ),
            signal,
          )
          const { data } = result
          const scanned: Line[] = []
          for (const block of data.blocks ?? [])
            for (const paragraph of block.paragraphs)
              for (const line of paragraph.lines) {
                const { x0, y0, x1, y1 } = line.bbox
                let text = ''
                for (const [i, word] of line.words.entries()) {
                  const prev = line.words[i - 1]
                  const gap = prev ? word.bbox.x0 - prev.bbox.x1 : 0
                  text += (prev ? (gap > (y1 - y0) * 2.2 ? '\t' : ' ') : '') + word.text
                }
                const value = cleanOcr(text || line.text)
                if (value)
                  scanned.push({
                    x: x0,
                    y: y0,
                    width: x1 - x0,
                    height: y1 - y0,
                    text: value,
                    score: line.confidence,
                  })
              }
          if (!scanned.length && data.text.trim())
            scanned.push({
              x: 0,
              y: 0,
              width: 1,
              height: 1,
              text: cleanOcr(data.text),
              score: data.confidence,
            })
          lines = mergeLines(native, scanned, opts.mode === 'columns')
          if (scanned.length) score = data.confidence
        }
        const text = lines
          .map((row) => row.text)
          .join('\n')
          .trim()
        onPage({
          n: number,
          source: !text ? 'error' : !scan ? 'layer' : mixed ? 'mixed' : 'ocr',
          text,
          score,
          low: lines.filter((row) => row.score !== undefined && row.score < 78).map((row) => row.text),
          preview,
          table: !!(grid(text) && text.includes('\t') && text.includes('\n')),
          rotation: opts.rotation,
        })
      } catch (err) {
        if (signal.aborted || (err instanceof Error && err.message === 'timeout')) throw err
        if (import.meta.env.DEV) console.warn(err)
        onPage({
          n: number,
          source: 'error',
          text: '',
          low: [],
          preview,
          table: false,
          rotation: opts.rotation,
        })
      } finally {
        page?.cleanup()
        canvas.width = canvas.height = 0
      }
      report(number, 1)
    }
  } finally {
    signal.removeEventListener('abort', close)
    if (!signal.aborted) await task?.destroy().catch(() => {})
    worker?.destroy()
    close()
    urls.forEach((src) => URL.revokeObjectURL(src))
  }
}
