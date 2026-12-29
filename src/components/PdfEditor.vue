<script setup lang="ts">
import type { PdfOptions } from '../core/pdf'
import { t } from '../state'

defineProps<{ tool: 'merge' | 'split' | 'imgpdf' }>()
const config = defineModel<PdfOptions>({ required: true })
</script>
<template>
  <div class="stack">
    <template v-if="tool === 'split'">
      <label class="field"
        >{{ t('拆分方式', 'Split into') }}
        <select v-model="config.split">
          <option value="pages">{{ t('每页一个文件', 'One file per page') }}</option>
          <option value="groups">{{ t('每 N 页一个文件', 'One file per N pages') }}</option>
          <option value="range">
            {{ t('提取指定页面为一个文件', 'Extract selected pages to one PDF') }}
          </option>
        </select>
      </label>
      <label v-if="config.split === 'groups'" class="field"
        >{{ t('每个文件的页数', 'Pages per file')
        }}<input v-model.number="config.groupSize" type="number" min="1" max="5000"
      /></label>
      <label v-if="config.split === 'range'" class="field"
        >{{ t('页码范围', 'Page ranges')
        }}<input v-model="config.ranges" type="text" placeholder="1-3, 5, 7-9" maxlength="5000"
      /></label>
      <p class="hint">
        {{
          config.split === 'range'
            ? t(
                '从第 1 页开始，按输入顺序提取。例如 3, 1-2。',
                'Start with page 1. Pages follow the order entered, e.g. 3, 1-2.',
              )
            : t(
                '一次最多输出 500 个文件，可分别下载或打包。',
                'Download up to 500 files individually or in a ZIP.',
              )
        }}
      </p>
    </template>
    <template v-else>
      <label class="field"
        >{{ t('输出文件名', 'Output filename')
        }}<input v-model="config.name" type="text" placeholder="FileKit.pdf" maxlength="100"
      /></label>
      <template v-if="tool === 'imgpdf'">
        <label class="field"
          >{{ t('页面尺寸', 'Page size') }}
          <select v-model="config.paper">
            <option value="auto">{{ t('根据图片自适应', 'Fit each image') }}</option>
            <option value="a4">{{ t('A4 纵向', 'A4 portrait') }}</option>
            <option value="landscape">{{ t('A4 横向', 'A4 landscape') }}</option>
          </select>
        </label>
        <label class="field"
          >{{ t('页边距 (mm)', 'Margins (mm)')
          }}<input v-model.number="config.margin" type="number" min="0" max="80"
        /></label>
      </template>
      <p class="hint">
        {{
          t(
            '按列表顺序生成 PDF，可用箭头调整文件顺序。',
            'Use the arrows to arrange files in the desired order.',
          )
        }}
      </p>
    </template>
    <p v-if="tool !== 'imgpdf'" class="hint">
      {{
        t(
          '不支持加密 PDF。合并和拆分会重建文档，原有的数字签名及交互表单可能失效。',
          'Encrypted PDFs are unsupported. Digital signatures and interactive forms may not survive rebuilding.',
        )
      }}
    </p>
  </div>
</template>
