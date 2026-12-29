import { videoSignature } from './video/header'
import { runVideo } from './video/engine'
import {
  accepts,
  fileCountOK,
  tools,
  isStudio,
  isStudioVideo,
  isVideoTool,
  videoEnabled,
  type ToolId,
} from './catalog'
import { sniff } from './inspection'
export const kinds = ['image', 'video', 'audio', 'pdf', 'text', 'other'] as const
export type Kind = (typeof kinds)[number]
export type Selection = { kind: Kind; raw: File; file: File }
async function classify(raw: File): Promise<Selection> {
  try {
    const head = new Uint8Array(await raw.slice(0, 256).arrayBuffer())
    const signature = sniff(head)
    const movie = videoEnabled && signature === 'unknown' && videoSignature(head)
    if (movie) {
      const type = movie === 'WebM' ? 'video/webm' : movie === 'MOV' ? 'video/quicktime' : 'video/mp4'
      const file =
        raw.type === type ? raw : new File([raw], raw.name, { type, lastModified: raw.lastModified })
      return { raw, file, kind: 'video' }
    }
    if (videoEnabled && signature === 'unknown') {
      const ascii = String.fromCharCode(...head.slice(0, 24))
      if (
        /^(ID3|fLaC|OggS|RIFF....WAVE|....ftypM4[AB] )/s.test(ascii) ||
        (head[0] === 255 && (head[1] & 224) === 224) ||
        /^audio\//.test(raw.type)
      )
        return { raw, file: raw, kind: 'audio' }
    }
    if (signature !== 'unknown') {
      const pdf = signature === 'pdf'
      const type = pdf ? 'application/pdf' : 'image/' + signature
      const file =
        type === raw.type ? raw : new File([raw], raw.name, { lastModified: raw.lastModified, type })
      return { raw, file, kind: pdf ? 'pdf' : 'image' }
    }
  } catch {
    /* An unreadable file can still be renamed. The processor reports the exact error. */
  }
  const kind = accepts('split', raw)
    ? 'pdf'
    : accepts('photo', raw)
      ? 'image'
      : accepts('clean', raw)
        ? 'text'
        : 'other'
  return { raw, file: raw, kind }
}
export async function classifyAll(files: File[], signal = new AbortController().signal) {
  const result: Selection[] = []
  for (let i = 0; i < files.length && !signal.aborted; i += 12)
    result.push(...(await Promise.all(files.slice(i, i + 12).map(classify))))
  const candidates = result.filter((s) => s.kind === 'video' || s.kind === 'audio')
  if (candidates.length && typeof Worker !== 'undefined' && !signal.aborted) {
    try {
      const valid = await runVideo({ action: 'detect', files: candidates.map((s) => s.file) }, signal)
      candidates.forEach((item, i) => {
        if (valid[i] === 'audio') {
          if (item.kind === 'video')
            item.file = new File([item.raw], item.raw.name, {
              type: item.file.type === 'video/webm' ? 'audio/webm' : 'audio/mp4',
              lastModified: item.raw.lastModified,
            })
          item.kind = 'audio'
        } else if (valid[i] === true) {
          item.kind = 'video'
        } else if (!valid[i]) {
          item.kind = 'other'
          item.file = item.raw
        }
      })
    } catch {
      // A direct open repeats the authoritative track check and reports the cause.
    }
  }
  return result
}
const order: ToolId[] = [
  'photo',
  'cover',
  'mute',
  'trim',
  'video-compress',
  'gif',
  'video-convert',
  'transcribe',
  'extract',
  'compress',
  'resize',
  'merge',
  'split',
  'ocr',
  'clean',
  'diff',
  'tts',
  'convert',
  'strip',
  'imgpdf',
  'rename',
  'duplicates',
]
export function recommend(selected: Selection[]) {
  const compatible = tools
    .filter(
      ({ id }) =>
        selected.length &&
        selected.every(({ kind }) => {
          if (id === 'transcribe' || id === 'extract') return kind === 'video' || kind === 'audio'
          if (isVideoTool(id) || isStudioVideo(id)) return kind === 'video'
          if (id === 'rename' || id === 'duplicates') return true
          if (id === 'merge' || id === 'split' || id === 'ocr') return kind === 'pdf'
          if (id === 'clean' || id === 'diff' || id === 'tts') return kind === 'text'
          return kind === 'image'
        }),
    )
    .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
  const actions = compatible.map((item) => {
    const large =
      (item.cat === 'text' || item.id === 'tts') && selected.some((s) => s.file.size > 512 * 1024)
    return {
      item,
      enabled:
        !large && (isStudio(item.id) || isVideoTool(item.id) || fileCountOK(item.id, selected.length)),
      large,
    }
  })
  const primary = actions.filter((a) => a.enabled).slice(0, 3)
  return { primary, more: actions.filter((a) => !primary.includes(a)) }
}
