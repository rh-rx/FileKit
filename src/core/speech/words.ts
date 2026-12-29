export type Cue = { start: number; end: number; text: string }
export function correctCues(cues: Cue[], durationMs: number) {
  return (
    cues.length > 0 &&
    cues.every(
      (c, i) =>
        Number.isInteger(c.start) &&
        Number.isInteger(c.end) &&
        c.start >= 0 &&
        c.end > c.start &&
        c.end <= durationMs &&
        (!i || c.start >= cues[i - 1].end) &&
        c.text.trim(),
    )
  )
}
export function timestamp(ms: number, srt = false) {
  const two = (n: number) => String(n).padStart(2, '0')
  return (
    [Math.floor(ms / 3600000), Math.floor(ms / 60000) % 60, Math.floor(ms / 1000) % 60]
      .map(two)
      .join(':') +
    (srt ? ',' : '.') +
    String(ms % 1000).padStart(3, '0')
  )
}
export function subtitles(cues: Cue[], format: 'txt' | 'srt' | 'vtt', times = false, origin = 0) {
  if (!correctCues(cues, Number.MAX_SAFE_INTEGER) || origin > cues[0].start) throw Error('cues')
  const srt = format === 'srt'
  return (
    (format === 'vtt' ? 'WEBVTT\n\n' : '') +
    cues
      .map((c, i) => {
        const start = timestamp(c.start - origin, srt),
          end = timestamp(c.end - origin, srt)
        const text = c.text.trim().replace(/\r\n?/g, '\n')
        if (format === 'txt') return (times ? '[' + start + '] ' : '') + text
        const body = text.replace(/\n\s*\n/g, '\n').replace(/-->/g, '→')
        return (
          (srt ? String(i + 1) + '\n' : '') +
          start +
          ' --> ' +
          end +
          '\n' +
          (srt ? body : body.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'))
        )
      })
      .join(format === 'txt' ? '\n' : '\n\n') +
    '\n'
  )
}
const numbers = '零一二三四五六七八九'
const digits = (str: string) => str.replace(/\d/g, (d) => numbers[Number(d)])
function numberWords(num: string, initial = true): string {
  if (num.length > 12 || /^0\d/.test(num)) return digits(num)
  const value = Number(num)
  if (value < 10) return numbers[value]
  for (const [unit, word] of [
    [100000000, '亿'],
    [10000, '万'],
    [1000, '千'],
    [100, '百'],
    [10, '十'],
  ] as const) {
    if (value < unit) continue
    const high = Math.floor(value / unit),
      low = value % unit
    return (
      (value < 20 && initial ? '' : numberWords(String(high), initial)) +
      word +
      (low ? (low < unit / 10 ? '零' : '') + numberWords(String(low), false) : '')
    )
  }
  return num
}
export function pronunciation(raw: string) {
  return raw
    .normalize('NFKC')
    .replace(/https?:\/\/[^\s，。！、？]+/gi, (str) =>
      digits(
        str
          .replace(/^https?:\/\//i, '')
          .replaceAll('.', ' 点 ')
          .replaceAll('/', ' 斜杠 '),
      ),
    )
    .replace(
      /(编号|工号|电话|手机号|验证码|订单号|尾号|账号|邮编)([ :#]*)([\d-]+)/g,
      (_, hint, sep, value) => hint + sep + digits(value),
    )
    .replace(/([¥￥])\s*(\d+(?:,\d{3})*(?:\.\d+)?)(?:[ \t]*元)?/g, '$2元')
    .replace(
      /\b(\d{4})[-/](0?[1-9]|1[0-2])[-/](0?[1-9]|[12]\d|3[01])\b/g,
      (_, year, month, day) => digits(year) + '年' + Number(month) + '月' + Number(day) + '日',
    )
    .replace(/\d{4}(?=\s*年)|\d{11,}/g, digits)
    .replace(/\d{1,3}(?:,\d{3})+(?!\d)/g, (n) => n.replaceAll(',', ''))
    .replace(
      /(\d+)(?:\.(\d+))?([%％]?)/g,
      (_, int, dec, percent) =>
        (percent ? '百分之' : '') + numberWords(int) + (dec ? '点' + digits(dec) : ''),
    )
}
export function phrases(raw: string) {
  const output: string[] = []
  for (const p of raw.split(/\n+/)) {
    let part = ''
    for (const letter of p.trim()) {
      part += letter
      if (
        /[。！？!?；;]$/.test(letter) ||
        part.length >= 88 ||
        (part.length >= 48 && /[，,、\s]/.test(letter))
      ) {
        if (/[\p{L}\p{N}]/u.test(part)) output.push(part.trim())
        part = ''
      }
    }
    if (/[\p{L}\p{N}]/u.test(part)) output.push(part.trim())
  }
  return output
}
export function joinPcm(segments: Float32Array[], gapMs: number) {
  const gap = Math.round(gapMs * 16)
  const size = segments.reduce((n, s) => n + s.length, 0) + gap * (segments.length - 1)
  if (!segments.length || !Number.isSafeInteger(size) || gap < 0 || size > 16000 * 1200)
    throw Error('length')
  const out = new Float32Array(size)
  let offset = 0
  for (const segment of segments) {
    let peak = 0
    for (const value of segment) peak = Math.max(peak, Math.abs(value))
    if (!Number.isFinite(peak) || peak < 0.00001 || segment.length < 800) throw Error('speech')
    const gain = 0.94 / Math.max(0.94, peak)
    for (let i = 0; i < segment.length; i++) {
      out[offset + i] = segment[i] * gain * Math.min(1, i / 64, (segment.length - 1 - i) / 64)
    }
    offset += segment.length + gap
  }
  return out
}
