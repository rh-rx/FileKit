<script setup lang="ts">
import { ref } from 'vue'
import { Plus, Download, Upload, Trash2, ChevronRight, Workflow, ArrowRight } from '@lucide/vue'
import { t, tr, flows, notify, displayFlowName } from '../state'
import { newStep, parseFlow, type Flow } from '../core/flow'
import { getTool } from '../core/catalog'
import { download } from '../core/files'
import { errorText } from '../errors'
import ToolIcon from './ToolIcon.vue'
import Modal from './Modal.vue'

const emit = defineEmits<{ open: [{ flow: Flow; index: number }] }>()
const input = ref<HTMLInputElement>()
const deleting = ref<number>()
function start() {
  emit('open', { index: -1, flow: { name: t('新工作流', 'New workflow'), steps: [newStep('resize')] } })
}
function exportFlow(flow: Flow) {
  download({
    name: flow.name + '.json',
    blob: new Blob([JSON.stringify(flow, null, 2)], { type: 'application/json' }),
  })
}
async function load(e: Event) {
  const node = e.target as HTMLInputElement
  const file = node.files?.[0]
  if (!file) return
  node.value = ''
  try {
    if (file.size > 64000) throw new Error('flow')
    const flow = parseFlow(JSON.parse(await file.text()))
    emit('open', { flow, index: -1 })
  } catch {
    notify(errorText(new Error('flow')))
  }
}
function remove() {
  if (deleting.value !== undefined) flows.value.splice(deleting.value, 1)
  deleting.value = undefined
}
</script>
<template>
  <div class="section-title row spread">
    <div>
      <h1>{{ t('工作流', 'Workflows') }}</h1>
      <p>
        {{
          t(
            '组合多个步骤，一次处理整批图片。工作流保存在此浏览器。',
            'Combine steps for batch image processing. Saved in this browser.',
          )
        }}
      </p>
    </div>
    <div class="row actions">
      <input ref="input" type="file" accept=".json" hidden @change="load" />
      <button class="secondary" @click="input?.click()">
        <Upload />{{ t('导入 JSON', 'Import JSON') }}
      </button>
      <button class="primary" @click="start"><Plus />{{ t('新建工作流', 'New workflow') }}</button>
    </div>
  </div>
  <div v-if="flows.length" class="flow-grid">
    <article v-for="(flow, index) in flows" :key="index" class="card stack flow-card">
      <div class="row spread">
        <h2 class="cut">{{ displayFlowName(flow.name) }}</h2>
        <div class="row">
          <button
            class="icon-button"
            :title="t('导出 JSON', 'Export JSON')"
            :aria-label="t('导出 JSON', 'Export JSON')"
            @click="exportFlow(flow)"
          >
            <Download />
          </button>
          <button
            class="icon-button"
            :title="t('删除', 'Delete')"
            :aria-label="t('删除', 'Delete')"
            @click="deleting = index"
          >
            <Trash2 />
          </button>
        </div>
      </div>
      <div class="row path">
        <template v-for="(step, i) in flow.steps" :key="i">
          <ChevronRight v-if="i" />
          <div class="row flow-step">
            <ToolIcon :id="step.kind" />{{ tr(getTool(step.kind).title) }}
          </div>
        </template>
      </div>
      <div class="row spread">
        <span class="muted">{{ flow.steps.length }}{{ t(' 个步骤', ' steps') }}</span>
        <button
          class="link"
          @click="emit('open', { flow: { ...flow, name: displayFlowName(flow.name) }, index })"
        >
          {{ t('编辑与运行', 'Edit & run') }}<ArrowRight />
        </button>
      </div>
    </article>
  </div>
  <div v-else class="empty card">
    <Workflow />
    <h2>{{ t('创建第一个工作流', 'Create your first workflow') }}</h2>
    <button class="primary" @click="start">{{ t('新建工作流', 'New workflow') }}</button>
  </div>
  <Modal
    v-if="deleting !== undefined"
    :title="t('删除工作流', 'Delete workflow')"
    @close="deleting = undefined"
  >
    <p class="muted">
      {{ t('此操作不可撤销，要删除这个工作流吗？', 'This cannot be undone. Delete this workflow?') }}
    </p>
    <div class="modal-actions">
      <button class="secondary" @click="deleting = undefined">{{ t('取消', 'Cancel') }}</button><button
        class="danger"
        @click="remove"
      >
        {{ t('确认删除', 'Delete') }}
      </button>
    </div>
  </Modal>
</template>
