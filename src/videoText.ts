import { t, tr } from './state'
import type { VideoIssue, Stage } from './core/video/model'
import type { Phrase } from './core/catalog'

const reasons: Record<VideoIssue, Phrase> = {
  format: [
    '无法识别这个视频。请选择 MP4、MOV 或 WebM 文件。',
    'Choose a recognizable MP4, MOV or WebM video.',
  ],
  noVideo: [
    '文件中没有视频轨道，请换一个含画面的视频。',
    'No video track was found. Choose a file with a picture.',
  ],
  encrypted: ['检测到受保护的内容，无法处理。', 'Protected media cannot be processed.'],
  invalid: [
    '文件损坏或轨道信息不完整，请换一个视频。',
    'The file is damaged or incomplete. Try a different video.',
  ],
  timeline: [
    '时间轴或画面变换较复杂，无法安全复制。仍可尝试截封面。',
    'This timeline or display transform cannot be copied safely. Try capturing a frame.',
  ],
  codec: [
    '去声和截取支持 H.264 编码的 MP4 或 MOV。当前视频可在浏览器能解码时截封面。',
    'Mute and trim require H.264 in MP4 or MOV. Frame capture depends on your browser.',
  ],
  tracks: [
    '视频轨道数量或结构超出支持范围。请使用单视频轨素材。',
    'Unsupported track layout. Use a single video track.',
  ],
  tooLarge: [
    '超出本机视频导出限制，仍可尝试截封面。',
    'This file exceeds the local export budget. You can still try frame capture.',
  ],
  pixels: [
    '画面尺寸超出本机处理限制，请选择分辨率更低的视频。',
    'This resolution exceeds the device budget. Choose a smaller video.',
  ],
  hdr: [
    '此视频为 HDR，暂不支持直接复制。封面颜色可能与原片不同。',
    'HDR copying is unavailable. Captured colors may differ.',
  ],
  decode: [
    '当前浏览器无法解码画面，请尝试桌面版 Chrome 或 Edge，或换用 H.264 视频。',
    'This browser could not decode a picture. Try desktop Chrome or Edge, or an H.264 video.',
  ],
  unsupportedAudio: [
    '暂时只能保留 AAC 音轨。可勾选「同时去声音」后导出。',
    'Only AAC tracks can be kept. Select “Remove audio” to export without them.',
  ],
  noAudio: ['已无声音，原片没有音轨。', 'Already silent. The original has no audio tracks.'],
  selection: [
    '起点要早于终点，且两者都要在视频时长内。',
    'Set a start before the end, within the video duration.',
  ],
  unsafe: [
    '选区内没有完整的可导出片段。请扩大选区，至少覆盖两个安全边界。',
    'The selection has no complete segment. Extend it to include two safe boundaries.',
  ],
  sync: [
    '原音轨与画面无法安全对齐。请调整选区，或勾选「同时去声音」。',
    'Audio cannot be aligned safely. Change the selection or choose “Remove audio”.',
  ],
  verification: [
    '成品未通过画面、轨道或时间检查，已停止下载。请换一个选区或文件。',
    'Output checks failed. Download blocked. Try a different range or file.',
  ],
  worker: [
    '本地视频模块未能启动。请重新加载，或打开完整离线版 FileKit-Video.html。',
    'Could not start the video module. Reload or open the full FileKit-Video.html.',
  ],
  capture: [
    '当前画面无法生成封面。请换一个时间点。',
    'Could not capture this frame. Try a different time.',
  ],
  canceled: ['已取消，未生成文件。', 'Canceled. No file was created.'],
  sample: [
    '示例视频暂时无法加载。请重新加载页面，或选择本地视频。',
    'Example unavailable. Reload or choose a local file.',
  ],
  timeout: ['读取超时，请尝试较小的视频。', 'Timed out. Try a smaller video.'],
  memory: ['可用内存不足，请使用较小的视频。', 'Insufficient memory. Try a smaller video.'],
}
export const videoText = (code: VideoIssue) => tr(reasons[code])
export function progressText(stage: Stage) {
  if (stage === 'read') return t('读取轨道', 'Reading tracks')
  if (stage === 'copy') return t('正在处理', 'Processing')
  if (stage === 'check') return t('检查成品', 'Checking output')
  return t('抽查画面', 'Checking frames')
}
