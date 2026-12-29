import type { VideoTool, CoverFormat } from './core/video/model'
import { shallowRef } from 'vue'
import type { ToolKey } from './core/catalog'
import type { CleanOptions } from './core/text'
import type { Flow } from './core/flow'
import type { PdfOptions } from './core/pdf'
import type { ResultFile } from './core/files'
import type { Row, QueueState } from './useQueue'

// Drafts belong to one tab. There is deliberately no persistence or serialization here.
export type FileDraft = {
  kind: 'files'
  tool: ToolKey
  rows: Row[]
  flow: Flow
  source?: Flow
  pdf: PdfOptions
  groups: number[][]
  combined: ResultFile[]
  state: QueueState
  fault: string
  focus: number
}
export type TextDraft = {
  kind: 'text'
  tool: 'clean' | 'diff'
  a: string
  b: string
  options: CleanOptions
}
export type VideoDraft = {
  kind: 'video'
  tool: VideoTool
  file: File
  at: number
  start: number
  end: number
  mute: boolean
  format: CoverFormat
}
export type StudioDraft = {
  kind: 'studio'
  tool: import('./core/catalog').StudioTool
  data: import('./components/studio/context').StudioData
}
export type Draft = FileDraft | TextDraft | VideoDraft | StudioDraft
export const drafts = shallowRef<Draft[]>([])
export function park(item: Draft) {
  drafts.value = [item, ...drafts.value]
}
export function dispose(item: Draft) {
  drafts.value = drafts.value.filter((d) => d !== item)
}
export function takeDraft(tool: ToolKey, source?: Flow, requested?: Draft) {
  const current =
    requested ??
    drafts.value.find(
      (d) => d.tool === tool && (!source || (d.kind === 'files' && d.source === source)),
    )
  if (current) dispose(current)
  return current
}
