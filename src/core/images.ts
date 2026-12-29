import { limitOf, readMarkers, review, type ImageFacts, type Requirements } from './inspection'
import type { Reply } from './jobs'
import { fileStem, renamed, type ResultFile } from './files'
import type { Format, Photo, Resize, Step } from './flow'
type Surface = OffscreenCanvas | HTMLCanvasElement
type Source = ImageBitmap | HTMLImageElement
export function dimensions(w: number, h: number, rule: Resize) {
  const px = (n: number) => Math.max(1, Math.round(n))
  switch (rule.mode) {
    case 'width':
      return [rule.width, px((h * rule.width) / w)]
    case 'height':
      return [px((w * rule.height) / h), rule.height]
    case 'exact':
      return [rule.width, rule.height]
    case 'percent':
      return [px((w * rule.percent) / 100), px((h * rule.percent) / 100)]
  }
}
export function cropArea(w: number, h: number, p: Photo) {
  const scale = (Math.max(p.width / w, p.height / h) * p.zoom) / 100
  const width = p.width / scale,
    height = p.height / scale
  return { x: ((w - width) * p.x) / 100, y: ((h - height) * p.y) / 100, width, height }
}
function checkDimensions(w: number, h: number) {
  if (w <= 0 || h <= 0 || w > 16384 || h > 16384 || w * h > 40_000_000) throw new Error('dimension')
}
async function decode(file: Blob): Promise<Source> {
  try {
    if (typeof createImageBitmap === 'function')
      return await createImageBitmap(file, { imageOrientation: 'from-image' })
    const image = new Image()
    const url = URL.createObjectURL(file)
    try {
      image.src = url
      await image.decode()
      return image
    } finally {
      URL.revokeObjectURL(url)
    }
  } catch {
    throw new Error('image')
  }
}

export async function inspectImage(file: Blob): Promise<ImageFacts> {
  const img = await decode(file)
  try {
    checkDimensions(img.width, img.height)
    return { ...(await readMarkers(file)), width: img.width, height: img.height, bytes: file.size }
  } finally {
    if ('close' in img) img.close()
  }
}
function canvas(width: number, height: number): Surface {
  checkDimensions(width, height)
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, height)
  const node = document.createElement('canvas')
  node.width = width
  node.height = height
  return node
}

function paint(source: Source, w: number, h: number, format: Format, crop?: Photo) {
  const surface = canvas(w, h)
  const ctx = surface.getContext('2d') as
    CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null
  if (!ctx) throw new Error('canvas')
  if (format === 'jpeg') {
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, w, h)
  }
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  if (crop) {
    const box = cropArea(source.width, source.height, crop)
    ctx.drawImage(source, box.x, box.y, box.width, box.height, 0, 0, w, h)
  } else ctx.drawImage(source, 0, 0, w, h)
  return surface
}

async function encode(surface: Surface, fmt: Format, quality: number) {
  const type = 'image/' + fmt
  const data =
    'convertToBlob' in surface
      ? await surface.convertToBlob({ type, quality })
      : await new Promise<Blob>((resolve, reject) =>
          surface.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('encode'))), type, quality),
        )
  if (data.type !== type || !data.size) throw new Error('format')
  return data
}

// The final bound is always checked on bytes, never on a rounded display value.
async function fit(surface: Surface, format: Format, limit: number, canResize: boolean) {
  if (format === 'png') return encode(surface, format, 1)
  let low = canResize ? 0.42 : 0.06,
    high = 0.98
  let best = await encode(surface, format, high)
  if (best.size <= limit) return best
  best = await encode(surface, format, low)
  if (best.size > limit) return best
  for (let i = 0; i < 7; i++) {
    const q = (low + high) / 2
    const next = await encode(surface, format, q)
    if (next.size <= limit) {
      low = q
      best = next
    } else high = q
  }
  return best
}
async function imageStep(
  input: ResultFile,
  step: Exclude<Step, { kind: 'rename' }>,
  enforceRemoval = false,
): Promise<ResultFile> {
  const img = await decode(input.blob)
  try {
    const source = await readMarkers(input.blob)
    if (source.format === 'unknown') throw new Error('image')
    let w = img.width,
      h = img.height,
      format: Format = ['bmp', 'avif'].includes(source.format) ? 'png' : (source.format as Format),
      quality = 0.96
    let limit = 0,
      shrink = false,
      crop: Photo | undefined
    checkDimensions(w, h)
    switch (step.kind) {
      case 'resize':
        ;[w, h] = dimensions(w, h, step.value)
        break
      case 'convert':
        format = step.value.format
        quality = step.value.quality / 100
        break
      case 'compress':
        format = step.value.format
        if (step.value.mode === 'size') {
          limit = limitOf(step.value)
          shrink = step.value.shrink
        } else quality = step.value.quality / 100
        break
      case 'photo':
        crop = step.value
        w = crop.width
        h = crop.height
        format = crop.format ?? 'jpeg'
        limit = limitOf(crop)
        break
      case 'strip':
        break
    }
    // Keep a small file byte-for-byte when conversion is unnecessary. A preceding
    // strip step has already removed its metadata if requested by the user.
    if (
      limit &&
      !enforceRemoval &&
      (step.kind === 'compress' ||
        (step.kind === 'photo' &&
          step.value.keep &&
          !step.value.strip &&
          step.value.zoom === 100 &&
          img.width === w &&
          img.height === h)) &&
      source.format === format &&
      input.blob.size <= limit
    ) {
      const ext = format === 'jpeg' ? 'jpg' : format
      const originalName = input.name.split('.').pop()?.toLowerCase()
      return {
        ...input,
        name:
          originalName === ext || originalName === format
            ? input.name
            : fileStem(input.name) + '.' + ext,
        width: w,
        height: h,
        kept: true,
      }
    }
    for (let round = 0; round < 12; round++) {
      const surface = paint(img, w, h, format, crop)
      let blob: Blob
      try {
        blob = limit
          ? await fit(surface, format, limit, shrink)
          : await encode(surface, format, quality)
      } finally {
        surface.width = surface.height = 1
      }
      // Return a readable result if a hard combination is impossible. The independent
      // final review below keeps it out of the approved download group.
      if (!limit || blob.size <= limit || !shrink || (w === 1 && h === 1) || round === 11) {
        const ext = format === 'jpeg' ? 'jpg' : format
        return { name: fileStem(input.name) + '.' + ext, blob, width: w, height: h }
      }
      const factor = Math.min(0.9, Math.sqrt(limit / blob.size) * 0.94)
      w = Math.max(1, Math.floor(w * factor))
      h = Math.max(1, Math.floor(h * factor))
    }
    throw new Error('size')
  } finally {
    if ('close' in img) img.close()
  }
}

export async function runSteps(file: File, steps: Step[], index: number) {
  let result: ResultFile = { name: file.name, blob: file }
  for (const step of steps) {
    if (step.kind === 'rename') result.name = renamed(result.name, step.value, index)
    else result = await imageStep(result, step)
  }
  return result
}
// Read exported bytes again; never rely on the input filename, MIME or requested canvas size.
async function verified(file: ResultFile): Promise<ResultFile> {
  const facts = await inspectImage(file.blob)
  return { ...file, facts, width: facts.width, height: facts.height }
}
export async function processImage(
  file: File,
  steps: Step[],
  index: number,
  goal?: Requirements,
): Promise<Reply> {
  let output: ResultFile = { name: file.name, blob: file }
  let alternative: ResultFile | undefined
  let rewritten = false
  const check = goal !== undefined
  for (const step of steps) {
    if (step.kind === 'rename') {
      output.name = renamed(output.name, step.value, index)
      if (alternative && alternative !== output)
        alternative.name = renamed(alternative.name, step.value, index)
      continue
    }
    // Only format conversion may be skipped by an explicit choice. Never offer an
    // earlier image if that would undo a crop or a metadata removal step.
    if (step.kind !== 'convert') alternative = undefined
    const effective =
      step.kind === 'compress' && (goal?.width || goal?.height)
        ? { ...step, value: { ...step.value, shrink: false } }
        : step
    output = await imageStep(output, effective, !!goal?.removeMetadata && !rewritten)
    if (!output.kept) rewritten = true
    if ((step.kind === 'compress' && step.value.mode === 'size') || step.kind === 'photo')
      alternative = output
  }
  if (!check) return { results: [output] }
  if (goal.removeMetadata && !rewritten) {
    output = await imageStep(output, { kind: 'strip', value: {} }, true)
    alternative = undefined
  }
  const result = await verified({ ...output, kept: output.blob === file })
  if (
    alternative &&
    alternative.blob !== output.blob &&
    review(result.facts!, goal, result.name).length
  ) {
    const earlier = await verified({ ...alternative, kept: alternative.blob === file })
    if (!review(earlier.facts!, goal, earlier.name).length)
      return { results: [result], alternative: earlier }
  }
  return { results: [result] }
}
