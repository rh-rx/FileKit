import type { Requirements } from './inspection'
import type { Step } from './flow'
import type { PdfOptions } from './pdf'
import type { ResultFile } from './files'
export type Job =
  | { type: 'merge' | 'imgpdf'; files: File[]; config: PdfOptions }
  | { type: 'split'; file: File; config: PdfOptions }
  | { type: 'steps'; file: File; steps: Step[]; index: number; goal?: Requirements }
  | { type: 'duplicates'; files: File[] }
  | { type: 'zip'; results: ResultFile[] }
export interface Reply {
  results: ResultFile[]
  groups?: number[][]
  alternative?: ResultFile
}
export type Message =
  | { type: 'progress'; progress: number }
  | { type: 'done'; value: Reply }
  | { type: 'error'; error: string }
