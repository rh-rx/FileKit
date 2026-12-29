import { validRequirements, type Requirements } from './inspection'
import { newRename, type RenamePattern } from './files'
export type Format = 'jpeg' | 'png' | 'webp'
export type Resize = {
  mode: 'width' | 'height' | 'exact' | 'percent'
  width: number
  height: number
  percent: number
}
export type Compression = {
  mode: 'size' | 'quality'
  kb: number
  bytes?: number
  quality: number
  format: 'jpeg' | 'webp'
  shrink: boolean
}
export type Crop = { x: number; y: number; zoom: number }
export type Photo = Crop & {
  width: number
  height: number
  kb: number
  bytes?: number
  format?: Format
  strip?: boolean
  keep?: boolean
}
export type Step =
  | { kind: 'compress'; value: Compression }
  | { kind: 'convert'; value: { format: Format; quality: number } }
  | { kind: 'resize'; value: Resize }
  | { kind: 'strip'; value: Record<string, never> }
  | { kind: 'rename'; value: RenamePattern }
  | { kind: 'photo'; value: Photo }

export const stepKinds = ['resize', 'convert', 'compress', 'strip', 'photo', 'rename'] as const
export type StepKind = Step['kind']
export interface Flow {
  name: string
  steps: Step[]
  requirements?: Requirements
}

export function newStep(kind: StepKind): Step {
  switch (kind) {
    case 'compress':
      return { kind, value: { mode: 'size', kb: 200, quality: 82, format: 'jpeg', shrink: true } }
    case 'resize':
      return { kind, value: { mode: 'width', width: 1200, height: 800, percent: 50 } }
    case 'convert':
      return { kind, value: { format: 'webp', quality: 90 } }
    case 'strip':
      return { kind, value: {} }
    case 'photo':
      return { kind, value: { width: 295, height: 413, kb: 200, x: 50, y: 50, zoom: 100 } }
    case 'rename':
      return { kind, value: newRename() }
  }
}
export function defaultFlows(): Flow[] {
  return [
    { name: '报名照片', steps: [newStep('photo'), newStep('rename')] },
    { name: '网页配图', steps: [newStep('resize'), newStep('convert'), newStep('rename')] },
  ]
}
export const copyFlow = (flow: Flow): Flow => JSON.parse(JSON.stringify(flow))
export function intIn(value: unknown, lo: number, hi: number) {
  return typeof value === 'number' && Number.isInteger(value) && value >= lo && value <= hi
}
export function validStep(step: Step) {
  if (!step || !step.value || typeof step.value !== 'object') return false
  const size = (v: unknown) => intIn(v, 1, 16384)
  const kb = (v: unknown) => intIn(v, 1, 102400)
  const percent = (v: unknown) => intIn(v, 1, 100)
  const format = (v: unknown) => v === 'jpeg' || v === 'webp'
  const str = (v: unknown) => typeof v === 'string' && v.length <= 100
  switch (step.kind) {
    case 'compress': {
      const v = step.value
      if (v.bytes !== undefined && !intIn(v.bytes, 1, 104857600)) return false
      return (
        format(v.format) &&
        typeof v.shrink === 'boolean' &&
        kb(v.kb) &&
        percent(v.quality) &&
        ['size', 'quality'].includes(v.mode)
      )
    }
    case 'resize': {
      const v = step.value
      return (
        ['width', 'height', 'exact', 'percent'].includes(v.mode) &&
        size(v.width) &&
        size(v.height) &&
        intIn(v.percent, 1, 500)
      )
    }
    case 'convert':
      return (format(step.value.format) || step.value.format === 'png') && percent(step.value.quality)
    case 'photo': {
      const v = step.value
      if (v.bytes !== undefined && !intIn(v.bytes, 1, 104857600)) return false
      if (v.format !== undefined && !['jpeg', 'png', 'webp'].includes(v.format)) return false
      if ([v.strip, v.keep].some((o) => o !== undefined && typeof o !== 'boolean')) return false
      return (
        size(v.width) &&
        size(v.height) &&
        kb(v.kb) &&
        intIn(v.x, 0, 100) &&
        intIn(v.y, 0, 100) &&
        intIn(v.zoom, 100, 400)
      )
    }
    case 'rename': {
      const v = step.value
      return (
        ['affix', 'series', 'replace'].includes(v.mode) &&
        intIn(v.start, 0, 99999999) &&
        intIn(v.pad, 1, 8) &&
        [v.prefix, v.suffix, v.find, v.replacement].every(str) &&
        (v.mode !== 'replace' || !!v.find)
      )
    }
    case 'strip':
      return true
    default:
      return false
  }
}
export function parseFlow(raw: unknown): Flow {
  const v = raw as Flow
  if (
    typeof v?.name !== 'string' ||
    !v.name.trim() ||
    v.name.length > 48 ||
    !Array.isArray(v.steps) ||
    !v.steps.length ||
    v.steps.length > 12 ||
    (v.requirements !== undefined && !validRequirements(v.requirements)) ||
    !v.steps.every(validStep)
  )
    throw new Error('flow')
  const steps = v.steps.map((step) => {
    const clean = newStep(step.kind)
    for (const key of Object.keys(clean.value))
      Reflect.set(clean.value, key, Reflect.get(step.value, key))
    if (clean.kind === 'compress' || clean.kind === 'photo') {
      const keys = clean.kind === 'photo' ? ['format', 'strip', 'keep', 'bytes'] : ['bytes']
      for (const k of keys)
        if (Object.hasOwn(step.value, k)) Reflect.set(clean.value, k, Reflect.get(step.value, k))
    }
    return clean
  })
  return {
    name: v.name.trim(),
    steps,
    ...(v.requirements ? { requirements: { ...v.requirements } } : {}),
  }
}
