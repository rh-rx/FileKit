import type { VideoTool } from './video/model'

const catalog = [
  {
    id: 'compress',
    cat: 'image',
    title: ['图片压缩', 'Compress images'],
    desc: ['按目标大小或画质压缩图片', 'Reduce file size or set a size limit'],
    color: 'teal',
    icon: 'ImageDown',
    keys: '压缩 体积 kb mb jpg webp jpeg png',
  },
  {
    id: 'convert',
    cat: 'image',
    title: ['格式转换', 'Convert images'],
    desc: ['JPG、PNG、WebP 格式互转', 'Convert between JPG, PNG and WebP'],
    color: 'blue',
    icon: 'RefreshCw',
    keys: '图片 jpeg avif jpg png webp 转换格式',
  },
  {
    id: 'resize',
    cat: 'image',
    title: ['调整尺寸', 'Resize images'],
    desc: ['按像素或比例缩放图片', 'Scale by pixels or percentage'],
    color: 'violet',
    icon: 'Scaling',
    keys: '图片 放大 缩小 大小 缩放 宽 高 crop',
  },
  {
    id: 'imgpdf',
    cat: 'pdf',
    title: ['图片转 PDF', 'Images to PDF'],
    desc: ['将多张图片合并为一个 PDF', 'Combine photos into one PDF'],
    color: 'rose',
    icon: 'FileImage',
    keys: 'image jpg png webp 打印',
  },
  {
    id: 'cover',
    cat: 'video',
    title: ['视频截封面', 'Capture a frame'],
    desc: ['从视频中选一帧保存为 JPG 或 PNG', 'Save a video frame as JPG or PNG'],
    color: 'orange',
    icon: 'Clapperboard',
    keys: '视频 提取 封面 截图 截帧 帧 画面 信息 时长 音轨 编码 照片 mp4 mov webm video thumbnail snapshot still',
  },
  {
    id: 'mute',
    cat: 'video',
    title: ['视频去声音', 'Mute video'],
    desc: ['移除全部音轨，保留原始画面', 'Remove all audio tracks without re-encoding'],
    color: 'violet',
    icon: 'VolumeX',
    keys: '视频 去声 静音 移除 声音 音频 消音 无声 录屏 mute audio sound mp4 mov video',
  },
  {
    id: 'trim',
    cat: 'video',
    title: ['快速截取视频', 'Trim video'],
    desc: ['按关键帧截取片段，可同时去声', 'Clip at keyframes, with optional mute'],
    color: 'teal',
    icon: 'Film',
    keys: '视频 裁剪 剪辑 剪切 片段 分割 截取 时长 关键帧 mp4 mov video clip cut trim split',
  },
  {
    id: 'video-compress',
    cat: 'video',
    title: ['视频指定大小压缩', 'Compress video'],
    desc: ['设置文件大小上限，实测成品是否达标', 'Fit a byte limit and check the result'],
    color: 'blue',
    icon: 'FileDown',
    keys: '视频 压缩 指定大小 减小 体积 限制 MB MiB 字节 码率 mp4 video size limit',
  },
  {
    id: 'gif',
    cat: 'video',
    title: ['视频转 GIF', 'Video to GIF'],
    desc: ['截取一段视频，制作循环动图', 'Make a looping GIF from a short clip'],
    color: 'rose',
    icon: 'Images',
    keys: 'gif 循环 动图 表情包 视频 帧率 mp4 animated',
  },
  {
    id: 'extract',
    cat: 'video',
    title: ['提取音频', 'Extract audio'],
    desc: ['从视频保存 MP3、M4A 或 WAV', 'Save a soundtrack as MP3, M4A or WAV'],
    color: 'orange',
    icon: 'AudioLines',
    keys: '视频 音频 提取 原声 音轨 声音 mp3 m4a wav audio video soundtrack',
  },
  {
    id: 'video-convert',
    cat: 'video',
    title: ['视频格式转换', 'Convert video'],
    desc: ['将 MP4、MOV、WebM 转为 MP4 或 WebM', 'MP4, MOV or WebM to MP4 or WebM'],
    color: 'violet',
    icon: 'FileVideo',
    keys: '视频 转码 转换格式 压制 格式转换 容器 h264 avc vp9 opus webm mp4 mov',
  },
  {
    id: 'transcribe',
    cat: 'audio',
    title: ['音频转文本', 'Transcribe audio'],
    desc: ['本机识别人声，校对并导出字幕', 'Edit speech as text, SRT or WebVTT'],
    color: 'teal',
    icon: 'Captions',
    keys: '录音 转文字 音频 视频 语音 识别 转写 听写 字幕 中英文 mp3 srt vtt txt wav video transcript asr speech to text',
  },
  {
    id: 'tts',
    cat: 'audio',
    title: ['文字转语音', 'Text to speech'],
    desc: ['试听文字朗读，导出 MP3', 'Preview narration and save an MP3'],
    color: 'blue',
    icon: 'Speech',
    keys: '文字转语音 朗读 音频 配音 合成 音色 文本 转音频 MP3 TTS txt',
  },
  {
    id: 'ocr',
    cat: 'pdf',
    title: ['扫描 PDF 转 Word', 'PDF to Word with OCR'],
    desc: ['识别中英文，导出可编辑 DOCX', 'Read scans and export editable DOCX'],
    color: 'rose',
    icon: 'ScanText',
    keys: 'PDF OCR 扫描件 文字 识别 可编辑 Word 文档 docx 中英文 转文字',
  },
  {
    id: 'merge',
    cat: 'pdf',
    title: ['PDF 合并', 'Merge PDFs'],
    desc: ['合并多个 PDF 文件', 'Join multiple PDFs in order'],
    color: 'rose',
    icon: 'Files',
    keys: '合成 整合 pdf',
  },
  {
    id: 'split',
    cat: 'pdf',
    title: ['PDF 拆分', 'Split PDF'],
    desc: ['按页拆分或提取指定页面', 'Split or extract a range of pages'],
    color: 'orange',
    icon: 'Scissors',
    keys: '截取 页面 提取 分割 pdf',
  },
  {
    id: 'rename',
    cat: 'file',
    title: ['批量重命名', 'Batch rename'],
    desc: ['自定义规则批量改名', 'Rename files using a pattern'],
    color: 'blue',
    icon: 'FolderPen',
    keys: '改名 替换 命名 编号 文件夹 zip',
  },
  {
    id: 'duplicates',
    cat: 'file',
    title: ['重复文件检测', 'Find duplicates'],
    desc: ['按文件内容找出重复项', 'Find files with identical content'],
    color: 'violet',
    icon: 'CopyCheck',
    keys: '去重 查重 相同 文件夹',
  },
  {
    id: 'strip',
    cat: 'image',
    title: ['清除图片信息', 'Remove metadata'],
    desc: ['移除照片中的定位和 EXIF 信息', 'Remove EXIF and location data'],
    color: 'teal',
    icon: 'ShieldCheck',
    keys: '隐私 gps 定位 照片 exif',
  },
  {
    id: 'photo',
    cat: 'image',
    title: ['证件照制作', 'ID photo'],
    desc: ['按报名要求裁剪、压缩并复核成品', 'Crop, compress and check an application photo'],
    color: 'orange',
    icon: 'ContactRound',
    keys: '报名 考试 证件 一寸 签证 照片 按要求处理 达标 检查 application photo',
  },
  {
    id: 'clean',
    cat: 'text',
    title: ['文本整理', 'Clean text'],
    desc: ['清理空格、空行和重复行', 'Tidy spacing and remove duplicate lines'],
    color: 'blue',
    icon: 'TextAlignStart',
    keys: '文字 排版 统计 字数 剪贴板 txt',
  },
  {
    id: 'diff',
    cat: 'text',
    title: ['文本对比', 'Compare text'],
    desc: ['快速定位两段文本的差异', 'Highlight differences line by line'],
    color: 'teal',
    icon: 'Columns2',
    keys: '比较 差异 文字 diff txt',
  },
] as const
export const studioVideos = ['video-compress', 'gif', 'extract', 'video-convert'] as const
export const studioTools = [...studioVideos, 'transcribe', 'tts', 'ocr'] as const
export type StudioVideo = (typeof studioVideos)[number]
export type StudioTool = (typeof studioTools)[number]
export const isStudio = (id?: string): id is StudioTool => studioTools.some((key) => key === id)
export const isStudioVideo = (id?: string): id is StudioVideo => studioVideos.some((key) => key === id)
export type Tool = (typeof catalog)[number]
export const videoEnabled =
  typeof document === 'undefined' || !document.querySelector('meta[name=filekit-lite]')
export const tools: readonly Tool[] = videoEnabled
  ? catalog
  : catalog.filter((tool) => tool.cat !== 'video' && !isStudio(tool.id))
export const videoTools = ['cover', 'mute', 'trim'] as const
export function isVideoTool(id?: string): id is VideoTool {
  return id === 'cover' || id === 'mute' || id === 'trim'
}
export type ToolId = Tool['id']
export type ToolKey = ToolId | 'flow'
export type Category = Tool['cat'] | 'all'
export type Phrase = readonly [string, string]
export const toolById = Object.fromEntries(catalog.map((tool) => [tool.id, tool])) as Record<
  ToolId,
  Tool
>
export const flowTool = {
  id: 'flow',
  cat: 'image',
  title: ['自定义工作流', 'Custom workflow'],
  desc: ['按顺序对每张图片执行多个步骤', 'Run multiple steps on each image'],
  color: 'teal',
  icon: 'Workflow',
} as const
export function getTool(id: ToolKey) {
  return id === 'flow' ? flowTool : toolById[id]
}
export const imagePattern = /\.(png|webp|jpe?g|avif|bmp)$/i
export const textPattern = /\.(txt|md|csv|json|log|tsv|srt|xml|ya?ml|html|css|js|ts)$/i
export function accepts(tool: ToolKey, file: File) {
  if (tool === 'rename' || tool === 'duplicates') return true
  if (tool === 'transcribe' || tool === 'extract')
    return (
      /\.(mp3|m4a|mp4|aac|wav|webm|opus|ogg|flac|mov|m4v)$/i.test(file.name) ||
      /^(audio|video)\//i.test(file.type)
    )
  if (isVideoTool(tool) || isStudioVideo(tool))
    return /\.(mp4|mov|webm|m4v)$/i.test(file.name) || /^video\//i.test(file.type)
  if (tool === 'merge' || tool === 'split' || tool === 'ocr')
    return /\.pdf$/i.test(file.name) || file.type === 'application/pdf'
  if (tool === 'diff' || tool === 'clean' || tool === 'tts')
    return textPattern.test(file.name) || file.type.startsWith('text/')
  return imagePattern.test(file.name) || /^image\/(jpeg|png|webp|bmp|avif)$/.test(file.type)
}
export function fileAccept(tool?: ToolKey) {
  if (!tool || tool === 'rename' || tool === 'duplicates') return ''
  if (tool === 'transcribe' || tool === 'extract')
    return 'audio/*,video/mp4,video/quicktime,video/webm,.m4a,.wav,.mp3,.mov,.webm,.mp4,.opus,.ogg,.aac,.flac'
  if (isVideoTool(tool) || isStudioVideo(tool))
    return '.mp4,.mov,.webm,.m4v,video/mp4,video/quicktime,video/webm'
  if (tool === 'merge' || tool === 'split' || tool === 'ocr') return '.pdf,application/pdf'
  if (tool === 'clean' || tool === 'diff' || tool === 'tts')
    return 'text/*,.txt,.md,.json,.csv,.log,.srt,.tsv,.yaml,.yml'
  return '.jpg,.jpeg,.png,.webp,.bmp,.avif'
}
export const maxFiles = (id: ToolKey) =>
  id === 'split' || id === 'clean' || isVideoTool(id) || isStudio(id) ? 1 : id === 'diff' ? 2 : 500
export const minFiles = (id: ToolKey) => (id === 'merge' || id === 'duplicates' ? 2 : 1)
export function fileCountOK(id: ToolKey, count: number) {
  return count >= minFiles(id) && count <= maxFiles(id)
}
export function searchTools(query: string) {
  const words = query.toLowerCase().trim().split(/\s+/)
  return tools.filter((item) => {
    const haystack = [...item.title, ...item.desc, item.keys, isStudio(item.id) ? 'v1.3 新增 new' : '']
      .join(' ')
      .toLowerCase()
    return words.every((word) => haystack.includes(word))
  })
}
