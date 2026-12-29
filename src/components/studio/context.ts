import { inject, watch, ref, type InjectionKey } from 'vue'
import { t, tr } from '../../state'
import {
  options,
  type MediaConfig,
  type MediaInfo,
  type Progress,
  type TimeSpan,
} from '../../core/studio/model'
import type { Cue } from '../../core/speech/words'
import type { VoiceLanguage } from '../../core/speech/engine'
import { isStudioVideo, type ToolKey, type StudioTool, type Phrase } from '../../core/catalog'
import type { PageNote, ScanConfig } from '../../core/document/pages'

export type StudioData = {
  tool: StudioTool
  file?: File
  info?: MediaInfo
  config: MediaConfig
  count: number
  scan: ScanConfig
  pages: PageNote[]
  current: number
  lang: VoiceLanguage
  strong: boolean
  cues: Cue[]
  cueTrack?: number
  origin: number
  text: string
  speed: number
  gap: number
  pronounce: boolean
}
export function blank(tool: StudioTool): StudioData {
  return {
    tool,
    config: options(isStudioVideo(tool) ? tool : 'extract'),
    count: 0,
    scan: { mode: 'auto', language: 'both', range: '', rotation: 0, deskew: true },
    pages: [],
    current: 0,
    lang: 'auto',
    strong: false,
    cues: [],
    cueTrack: undefined,
    origin: 0,
    text: '',
    speed: 1,
    gap: 220,
    pronounce: true,
  }
}
export type Transfer = TimeSpan & { track: number }
export const tracks = new WeakMap<File, Transfer>()
export type Context = {
  d: StudioData
  job: { stage: string; fraction: number; error: string; details: string }
  run: (
    stage: string,
    work: (signal: AbortSignal, p: Progress) => Promise<void>,
    record?: boolean,
  ) => Promise<void>
  open: (id: ToolKey, files?: File[]) => void
  add: (files: File[]) => void
}
export const studioKey: InjectionKey<Context> = Symbol('studio')
export const useStudio = () => inject(studioKey)!
export function fileUrl(getter: () => Blob | undefined) {
  const current = ref('')
  watch(
    getter,
    (blob, _, cleanup) => {
      const url = blob ? URL.createObjectURL(blob) : ''
      current.value = url
      if (url) cleanup(() => URL.revokeObjectURL(url))
    },
    { immediate: true },
  )
  return current
}
export function textInput(text: string, name: string) {
  return new File([text], name + '.txt', { type: 'text/plain;charset=utf-8' })
}
const errors: Record<string, Phrase> = {
  invalid: [
    '无法读取文件。请检查文件是否完整，或换一个支持的格式。',
    'Could not read the file. Check its format and integrity.',
  ],
  budget: [
    '可用视频码率不足。请提高上限、缩短时长或选择去声。',
    'Insufficient video budget. Raise the limit, trim or mute the clip.',
  ],
  range: ['请检查选择范围和参数。', 'Check the selected range and settings.'],
  pages: ['一次支持 1 至 100 页，请分批选择页码。', 'Choose a range of 1–100 pages at a time.'],
  noVideo: ['没有可用的视频轨道。', 'No video track was found.'],
  noAudio: ['没有音频轨道，请选择有声音的文件。', 'No audio track. Choose a file with sound.'],
  tooLarge: [
    '超出本机文件大小限制。请先分段。',
    'This file exceeds the device limit. Try a shorter clip.',
  ],
  pixels: [
    '画面或选区总像素过大。请缩小尺寸或缩短选区。',
    'Too many pixels. Reduce dimensions or duration.',
  ],
  tracks: ['不支持多条视频轨或超过 8 条音轨的文件。', 'Use one video track and up to 8 audio tracks.'],
  hdr: ['暂不支持 HDR 转码，请使用 SDR 视频。', 'HDR conversion is unavailable. Use SDR video.'],
  speech: [
    '语音模型启动或推理失败，请在较新的桌面 Chrome / Edge 上重试。',
    'Voice processing failed. Try a recent desktop Chrome or Edge.',
  ],
  pack: ['缺少有效的资源包，请安装或重新导入。', 'Install or reimport the verified resource pack.'],
  codec: [
    '当前浏览器缺少所需编解码器。请使用新版桌面 Chrome 或 Edge，或更换格式。',
    'The required codec is unavailable. Try recent desktop Chrome or Edge, or a different format.',
  ],
  sync: ['音画时间轴校验失败。请更换输入文件。', 'The audio and video timelines could not be aligned.'],
  verification: [
    '成品校验失败，已停止下载。请更换参数或文件。',
    'Output verification failed. Try different settings or a different file.',
  ],
  encrypted: [
    '文件受保护。请使用你有权处理的未加密副本。',
    'This file is protected. Use an authorized unencrypted copy.',
  ],
  length: [
    '已超出单次处理时长或输出容量，请缩短选区或分段处理。',
    'Duration or memory budget exceeded. Choose a shorter section.',
  ],
  memory: ['内存不足，请缩小文件或缩短选区。', 'Memory limit reached. Reduce file size or duration.'],
  blank: ['没有可用文字。可以重新识别或手动填写。', 'No text yet. Retry or enter text manually.'],
  timeout: ['处理超时。请缩小任务后重试。', 'Processing timed out. Try a smaller selection.'],
  worker: [
    '无法启动本机处理器，请使用新版浏览器或离线版。',
    'Could not start the local worker. Try a current browser or offline build.',
  ],
  sample: ['未找到示例文件，请重新载入页面。', 'Sample unavailable. Reload the app.'],
  table: [
    '请让每行的列数相同，用竖线分隔单元格。',
    'Use a vertical bar between cells and the same column count in each row.',
  ],
  cues: ['请修正空行、越界或重叠的字幕。', 'Fix empty lines, out-of-bounds times or overlapping cues.'],
  decode: ['当前浏览器无法解码此文件或画面。', 'The browser could not decode this file.'],
  text: ['请选择 512 KB 内的 UTF-8 纯文本文件。', 'Choose UTF-8 plain text up to 512 KB.'],
}
const stages: Record<string, Phrase> = {
  trial: ['试编视频片段', 'Encoding sample clips'],
  read: ['读取文件', 'Reading file'],
  audio: ['解码音频', 'Processing audio'],
  encode: ['正在编码', 'Encoding'],
  retry: ['调整码率，第二次编码', 'Adjusting bitrate for a second pass'],
  verify: ['校验成品', 'Verifying result'],
  gif: ['逐帧生成动图', 'Rendering GIF'],
  model: ['载入本机语音模型', 'Loading local voice model'],
  transcribe: ['识别语音', 'Transcribing speech'],
  tts: ['生成朗读音频', 'Synthesizing voice'],
  scan: ['按页识别', 'Reading pages'],
  docx: ['生成 Word 文档', 'Writing Word document'],
  preview: ['准备试听', 'Preparing preview'],
}
export const describeError = (code: string) => tr(errors[code] ?? errors.invalid)
export const stageName = (name: string) => (stages[name] ? tr(stages[name]) : t('处理中', 'Processing'))
