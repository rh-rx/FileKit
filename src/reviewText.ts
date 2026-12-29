import { t } from './state'
import { formatName, type ImageFacts, type Issue, type Requirements } from './core/inspection'
export const exactSize = (n: number) => n.toLocaleString('en-US') + ' B'
export function reason(issue: Issue, facts: ImageFacts, goal: Requirements) {
  switch (issue) {
    case 'format':
      return t('要求格式为 ', 'Required format is ') + formatName(goal.format!)
    case 'dimensions':
      return (
        t('要求尺寸为 ', 'Required size is ') +
        (goal.width ?? '*') +
        ' × ' +
        (goal.height ?? '*') +
        ' px'
      )
    case 'bytes':
      return t('超出上限 ', 'Over the limit by ') + exactSize(facts.bytes - goal.maxBytes!)
    case 'extension':
      return t('文件后缀与实际格式不一致', 'The extension and file format differ')
    case 'metadata':
      return facts.metadata === 'unknown'
        ? t('元数据未验证', 'Metadata unverified')
        : t('检测到元数据', 'Metadata detected')
    case 'unknown':
      return t('文件格式或尺寸未验证', 'Format or dimensions unverified')
    case 'privacy':
      return t('请重新处理以清除元数据', 'Run again to remove metadata')
    case 'crop':
      return t('取景已调整，请重新处理', 'Crop changed. Run again.')
  }
}
export function metadataText(facts: ImageFacts) {
  if (facts.gps) return t('含 EXIF 和 GPS 标记', 'EXIF and GPS tags found')
  if (facts.exif) return t('含 EXIF 信息', 'EXIF detected')
  if (facts.metadata === 'detected') return t('检测到元数据', 'Metadata found')
  if (facts.metadata === 'clear') return t('未发现常见标记', 'No common tags detected')
  return t('未验证', 'Unverified')
}
