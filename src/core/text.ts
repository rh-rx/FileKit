import { diffLines } from 'diff'
export type CleanOptions = {
  trim: boolean
  spaces: boolean
  empty: boolean
  unique: boolean
  join: boolean
}
export function clean(input: string, options: CleanOptions) {
  let lines = input.replace(/\r\n?/g, '\n').split('\n')
  if (options.trim) lines = lines.map((line) => line.trim())
  if (options.spaces) lines = lines.map((line) => line.replace(/[\t \u3000]+/g, ' '))
  if (options.empty) lines = lines.filter((line) => line.trim().length > 0)
  if (options.unique) lines = Array.from(new Set(lines))
  return lines.join(options.join ? ' ' : '\n')
}
export function compare(a: string, b: string) {
  return diffLines(a.replace(/\r\n?/g, '\n'), b.replace(/\r\n?/g, '\n'), {
    maxEditLength: 3200,
    timeout: 700,
  })
}
export function stats(text: string) {
  return { chars: Array.from(text).length, lines: text ? text.split(/\r\n|[\n\r]/).length : 0 }
}
