<script setup lang="ts">
import { computed, shallowRef, ref, watch } from 'vue'
import { Check, AlertCircle, ShieldCheck, FileCheck2, ScanSearch, Minus } from '@lucide/vue'
import { t } from '../state'
import { inspectImage } from '../core/images'
import { review, formatName, type ImageFacts, type Requirements, type Issue } from '../core/inspection'
import { exactSize, metadataText } from '../reviewText'
import type { Row } from '../useQueue'
const props = defineProps<{
  row: Row
  goal: Requirements
  issues?: Issue[]
  photo?: boolean
  valid: boolean
}>()
const original = shallowRef<ImageFacts>()
const error = ref(false)
watch(
  () => props.row.file,
  async (file, _, onCleanup) => {
    let live = true
    onCleanup(() => {
      live = false
    })
    original.value = undefined
    error.value = false
    try {
      const facts = await inspectImage(file)
      if (live) original.value = facts
    } catch {
      if (live) error.value = true
    }
  },
  { immediate: true },
)
const result = computed(() => props.row.output?.facts)
const facts = computed(() => result.value ?? original.value)
const problems = computed(() =>
  result.value
    ? (props.issues ?? [])
    : original.value
      ? review(original.value, props.goal, props.row.file.name)
      : [],
)
const discrepancy = computed(() => problems.value.length > 0)
const lines = computed(() => {
  const data = facts.value
  const g = props.goal
  if (!data) return []
  const line = (label: string, actual: string, limit: string, ...issues: Issue[]) => ({
    label,
    actual,
    limit,
    flag: issues.some((i) => problems.value.includes(i)),
  })
  return [
    line(
      t('格式', 'Format'),
      formatName(data.format),
      g.format ? formatName(g.format) : '',
      'format',
      'unknown',
    ),
    line(
      t('尺寸', 'Pixels'),
      data.width + ' × ' + data.height,
      g.width || g.height ? (g.width ?? '*') + ' × ' + (g.height ?? '*') : '',
      'dimensions',
    ),
    line(
      t('大小', 'Size'),
      exactSize(data.bytes),
      g.maxBytes ? '≤ ' + exactSize(g.maxBytes) : '',
      'bytes',
    ),
    line(
      t('元数据', 'Metadata'),
      metadataText(data),
      g.removeMetadata ? t('清除', 'Remove') : '',
      'metadata',
      'privacy',
    ),
  ]
})
</script>
<template>
  <section class="card report box" :class="{ verified: result }" aria-live="polite">
    <div class="row spread wrap report-heading">
      <h3 class="row">
        <FileCheck2 v-if="result" /><ScanSearch v-else />{{
          result ? t('成品检查', 'Final checks') : t('原图检查', 'Input checks')
        }}
      </h3>
      <b v-if="facts && valid" class="pill" :class="discrepancy ? 'warn' : 'pass'">{{
        result
          ? discrepancy
            ? t('未达标', 'Outside limits')
            : t('达标', 'Passed')
          : discrepancy
            ? t('需要调整', 'Needs changes')
            : t('符合当前要求', 'Meets checks')
      }}</b>
    </div>
    <p class="cut report-name" :title="row.output?.name ?? row.file.name">
      {{ row.output?.name ?? row.file.name }}
    </p>
    <template v-if="facts">
      <table>
        <thead>
          <tr>
            <th>{{ t('检查项', 'Check') }}</th>
            <th>{{ result ? t('最终文件', 'Export') : t('原图', 'Original') }}</th>
            <th>{{ t('要求', 'Target') }}</th>
            <th :aria-label="t('判定', 'Status')"></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="line in lines" :key="line.label" :class="{ mismatch: line.flag && valid }">
            <th scope="row">{{ line.label }}</th>
            <td>{{ line.actual }}</td>
            <td>{{ valid && line.limit ? line.limit : '—' }}</td>
            <td>
              <AlertCircle v-if="valid && line.flag" :aria-label="t('需调整', 'Needs changes')" />
              <Check v-else-if="valid && line.limit" class="good" :aria-label="t('符合', 'Passed')" />
              <Minus v-else class="muted" :aria-label="t('未指定', 'Not specified')" />
            </td>
          </tr>
        </tbody>
      </table>
      <p v-if="!result && problems.includes('extension')" class="hint warn-text">
        {{
          t(
            '原图后缀与实际格式不一致，将按内容处理。',
            'The extension differs from the detected format. Processing uses the actual format.',
          )
        }}
      </p>
      <p v-if="result && row.output?.kept" class="hint good">
        {{ t('已保留原始文件内容。', 'Original file contents preserved.') }}
      </p>
      <p
        v-if="original?.metadata === 'detected'"
        class="row hint"
        :class="result && facts.metadata === 'clear' ? 'good' : 'warn-text'"
      >
        <ShieldCheck />{{ t('原图', 'Original') }} · {{ metadataText(original)
        }}{{
          result && facts.metadata === 'clear'
            ? t('，成品未发现常见标记。', '. No common tags found in export.')
            : !goal.removeMetadata && !result
              ? t('，如需保留隐私请勾选清除选项。', '. Use metadata removal for privacy.')
              : ''
        }}
      </p>
      <p v-if="photo" class="hint manual">
        {{
          t(
            '需人工确认背景颜色、面部比例和接收方的其他要求。',
            'Check the background, face size and other submission rules yourself.',
          )
        }}
      </p>
    </template>
    <p class="hint" v-else>
      {{
        error
          ? t(
              '原图无法预检。处理时会再次尝试读取。',
              'Input check unavailable. Processing will try to read this file again.',
            )
          : t('正在读取图片…', 'Reading image…')
      }}
    </p>
  </section>
</template>
