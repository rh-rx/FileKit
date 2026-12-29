import { tr } from './state'
import type { Phrase } from './core/catalog'

const messages: Record<string, Phrase> = {
  dimension: [
    '图片尺寸超出限制，单边最长 16384 像素，最多 4000 万像素。',
    'Images must fit within 16,384 pixels per side and 40 MP.',
  ],
  image: ['无法读取这张图片，请检查格式或文件是否损坏。', 'This image is damaged or unsupported.'],
  canvas: [
    '当前浏览器缺少画布支持，请使用新版 Chrome、Edge 或 Firefox。',
    'Update your browser for canvas support.',
  ],
  size: [
    '无法达到指定大小，请调高体积上限或减小尺寸。',
    'Cannot meet the limit. Increase it or reduce dimensions.',
  ],
  format: [
    '当前浏览器不支持该输出格式，请更换格式。',
    'This browser does not support that output format.',
  ],
  range: [
    '页码无效或超出范围，请按 1-3, 5 的形式输入。',
    'Invalid pages. Check page numbers and use a list like 1-3, 5.',
  ],
  pages: ['一次最多生成 500 份文件，请改为分组拆分。', 'At most 500 outputs. Try larger groups.'],
  pdf: ['无法读取 PDF，请检查文件格式或完整性。', 'Cannot read this PDF. Check its format.'],
  encrypted: [
    '不支持加密的 PDF，请提供可直接读取的文件。',
    'Encrypted PDFs are unsupported. Choose an unencrypted file.',
  ],
  zipLimit: [
    '打包上限为 400 MB，请单独下载或分批处理。',
    'ZIP limit is 400 MB. Download individually or use smaller batches.',
  ],
  worker: [
    '无法启动本地处理线程，请使用新版浏览器。',
    'Cannot start a local worker. Use an up-to-date browser.',
  ],
  flow: ['工作流配置无效，请检查名称、步骤和参数。', 'Invalid workflow name, steps or settings.'],
  unknown: [
    '处理失败，请检查文件或减少单次处理数量。',
    'Processing failed. Check your files or use a smaller batch.',
  ],
}
export function errorText(error: unknown) {
  const code = error instanceof Error ? error.message : 'unknown'
  return tr(Object.hasOwn(messages, code) ? messages[code] : messages.unknown)
}
