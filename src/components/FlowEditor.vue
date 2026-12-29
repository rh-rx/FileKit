<script setup lang="ts">
import { ref } from 'vue'
import { ArrowDown, ArrowUp, Minus, Plus, Save, ChevronDown } from '@lucide/vue'
import { t, tr, notify, flows } from '../state'
import { newStep, stepKinds, parseFlow, type Flow, type StepKind } from '../core/flow'
import { getTool } from '../core/catalog'
import { errorText } from '../errors'
import StepEditor from './StepEditor.vue'
import RequirementsEditor from './RequirementsEditor.vue'
const flow = defineModel<Flow>({ required: true })
const source = defineModel<Flow>('source')
const open = ref(0)
const next = ref<StepKind>('convert')
function add() {
  flow.value.steps.push(newStep(next.value))
  open.value = flow.value.steps.length - 1
}
function move(i: number, direction: number) {
  const steps = flow.value.steps
  steps.splice(i + direction, 0, steps.splice(i, 1)[0])
  open.value = i + direction
}
function save() {
  try {
    const entry = parseFlow(flow.value)
    let index = source.value ? flows.value.indexOf(source.value) : -1
    if (index < 0) {
      if (flows.value.length >= 60) {
        notify(t('最多保存 60 个工作流', 'Up to 60 workflows can be saved.'))
        return
      }
      index = flows.value.length
    }
    flows.value[index] = entry
    source.value = flows.value[index]
    notify(t('已保存到工作流', 'Workflow saved'))
  } catch (e) {
    notify(errorText(e))
  }
}
</script>
<template>
  <div class="flow-editor stack">
    <label class="field"
      >{{ t('工作流名称', 'Workflow name') }}<input v-model="flow.name" type="text" maxlength="48"
    /></label>
    <div v-for="(step, i) in flow.steps" :key="i" class="node">
      <div class="row">
        <button class="node-title" :aria-expanded="open === i" @click="open = open === i ? -1 : i">
          <ChevronDown />{{ i + 1 }}. {{ tr(getTool(step.kind).title) }}
        </button>
        <button
          class="icon-button"
          :disabled="i === 0"
          :aria-label="t('步骤上移', 'Move step up')"
          @click="move(i, -1)"
        >
          <ArrowUp />
        </button>
        <button
          class="icon-button"
          :disabled="i === flow.steps.length - 1"
          :aria-label="t('步骤下移', 'Move step down')"
          @click="move(i, 1)"
        >
          <ArrowDown />
        </button>
        <button
          class="icon-button"
          :disabled="flow.steps.length === 1"
          :aria-label="t('移除步骤', 'Remove step')"
          @click="
            () => {
              flow.steps.splice(i, 1)
              open = -1
            }
          "
        >
          <Minus />
        </button>
      </div>
      <StepEditor v-if="open === i" v-model="flow.steps[i]" />
    </div>
    <div class="columns add-step">
      <select v-model="next" :aria-label="t('选择新步骤', 'Select new step')">
        <option v-for="kind in stepKinds" :key="kind" :value="kind">
          {{ tr(getTool(kind).title) }}
        </option>
      </select>
      <button class="secondary" :disabled="flow.steps.length >= 12" @click="add">
        <Plus />{{ t('添加步骤', 'Add step') }}
      </button>
    </div>
    <RequirementsEditor v-model="flow" />
    <button class="secondary" @click="save"><Save />{{ t('保存工作流', 'Save workflow') }}</button>
    <p class="hint">
      {{
        t(
          '每步使用上一步的输出。建议将体积限制放在最后一个图片步骤，避免后续重新编码改变大小。',
          'Each step uses the previous output. Apply size limits after other image operations to avoid re-encoding changes.',
        )
      }}
    </p>
  </div>
</template>
