<script setup lang="ts">
import { computed } from 'vue'
import { FileCheck2, AlertTriangle } from '@lucide/vue'
import { t } from '../state'
import { criteria, encodingAfterLimit, formatName } from '../core/inspection'
import type { Flow } from '../core/flow'
const flow = defineModel<Flow>({ required: true })
const implicit = computed(() => criteria({ name: '', steps: flow.value.steps }))
const formats = ['jpeg', 'png', 'webp'] as const
function toggle() {
  if (flow.value.requirements) delete flow.value.requirements
  else
    flow.value.requirements = Object.keys(implicit.value).length
      ? { ...implicit.value }
      : { maxBytes: 204800 }
}
function option(key: 'width' | 'height' | 'maxBytes' | 'removeMetadata') {
  const goal = flow.value.requirements
  if (!goal) return
  if (goal[key] !== undefined) delete goal[key]
  else if (key === 'removeMetadata') goal.removeMetadata = true
  else goal[key] = implicit.value[key] ?? { width: 413, height: 579, maxBytes: 204800 }[key]
}
</script>
<template>
  <section class="final-goals stack">
    <div v-if="encodingAfterLimit(flow.steps)" class="warning-box row">
      <AlertTriangle /><span>{{
        t(
          '压缩后还有图像处理步骤，体积可能再次增大。保留原顺序，按最终文件复核。',
          'Later image steps can increase the file size again. The order stays unchanged. Final files are rechecked.',
        )
      }}</span>
    </div>
    <label class="check"
      ><input type="checkbox" :checked="!!flow.requirements" @change="toggle" /><FileCheck2 />{{
        t('指定最终要求', 'Set final requirements')
      }}</label
    >
    <template v-if="flow.requirements">
      <p class="hint">
        {{
          t(
            '单独复核下列条件，不调整步骤。所选格式和尺寸需由流程生成。',
            'These checks are independent. Use the steps above to generate the requested format and size.',
          )
        }}
      </p>
      <div class="field">
        {{ t('最终格式', 'Final format') }}
        <div class="segment">
          <button :aria-pressed="!flow.requirements.format" @click="delete flow.requirements.format">
            {{ t('不限', 'Any') }}
          </button>
          <button
            v-for="fmt in formats"
            :key="fmt"
            :aria-pressed="flow.requirements.format === fmt"
            @click="flow.requirements.format = fmt"
          >
            {{ formatName(fmt) }}
          </button>
        </div>
      </div>
      <div class="columns">
        <div v-for="key in ['width', 'height'] as const" :key="key" class="field">
          <label class="check"
            ><input
              type="checkbox"
              :checked="flow.requirements[key] !== undefined"
              @change="option(key)"
            />{{ key === 'width' ? t('宽度', 'Width') : t('高度', 'Height') }} (px)</label
          >
          <input
            v-if="flow.requirements[key] !== undefined"
            v-model.number="flow.requirements[key]"
            type="number"
            :aria-label="key === 'width' ? t('最终宽度', 'Final width') : t('最终高度', 'Final height')"
            min="1"
            max="16384"
          />
        </div>
      </div>
      <div class="field">
        <label class="check"
          ><input
            type="checkbox"
            :checked="flow.requirements.maxBytes !== undefined"
            @change="option('maxBytes')"
          />{{ t('文件大小上限（字节）', 'Size limit (bytes)') }}</label
        >
        <input
          v-if="flow.requirements.maxBytes !== undefined"
          v-model.number="flow.requirements.maxBytes"
          type="number"
          :aria-label="t('最终字节上限', 'Final byte limit')"
          min="1"
          max="104857600"
        />
        <span v-if="flow.requirements.maxBytes" class="hint"
          >{{ flow.requirements.maxBytes / 1024 }} KB</span
        >
      </div>
      <label class="check"
        ><input
          type="checkbox"
          :checked="implicit.removeMetadata || flow.requirements.removeMetadata"
          :disabled="implicit.removeMetadata"
          @change="option('removeMetadata')"
        />{{ t('清除并复核元数据', 'Remove and check metadata') }}</label
      >
      <p v-if="!Object.keys(flow.requirements).length" class="hint warn-text">
        {{ t('至少选择一个条件，或取消指定最终要求。', 'Set a check or turn off final requirements.') }}
      </p>
    </template>
    <p v-else class="hint">
      {{
        t(
          '默认沿用步骤中的大小上限、证件照规格和清除信息要求。',
          'Uses size limits, photo specifications and metadata removal from the steps by default.',
        )
      }}
    </p>
  </section>
</template>
