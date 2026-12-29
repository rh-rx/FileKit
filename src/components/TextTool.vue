<script setup lang="ts">
import { park, type TextDraft } from '../drafts'
import { computed, onMounted, onBeforeUnmount, reactive, ref } from 'vue'
import { Copy, Download, Eraser, FileUp, ArrowRightLeft } from '@lucide/vue'
import { notify, t, tr, recordTask } from '../state'
import { clean, compare, stats, type CleanOptions } from '../core/text'
import { accepts } from '../core/catalog'
import { download } from '../core/files'
import ToolHeader from './ToolHeader.vue'
import FilePicker from './FilePicker.vue'

const props = defineProps<{ tool: 'clean' | 'diff'; files: File[]; draft?: TextDraft }>()
const emit = defineEmits<{ back: []; accepted: [] }>()
const a = ref(props.draft?.a ?? ''),
  b = ref(props.draft?.b ?? '')
const options = reactive<CleanOptions>(
  props.draft?.options ?? {
    trim: true,
    spaces: true,
    unique: false,
    empty: true,
    join: false,
  },
)
const labels = [
  ['trim', ['移除首尾空格', 'Trim lines']],
  ['spaces', ['合并多余空格', 'Collapse spaces']],
  ['empty', ['移除空行', 'Remove blank lines']],
  ['unique', ['删除重复行', 'Remove duplicates']],
  ['join', ['合并为一行', 'Join lines']],
] as const
const cleaned = computed(() => clean(a.value, options))
const differences = computed(() =>
  props.tool === 'diff' && (a.value || b.value) ? compare(a.value, b.value) : [],
)
const equal = computed(() => differences.value?.every((d) => !d.added && !d.removed))
const output = computed(() => {
  if (props.tool === 'clean') return cleaned.value
  return (
    differences.value
      ?.map((d) =>
        d.value
          .replace(/\n$/, '')
          .split('\n')
          .map((line) => (d.added ? '+ ' : d.removed ? '- ' : '  ') + line)
          .join('\n'),
      )
      .join('\n') ?? ''
  )
})
function count(text: string) {
  const v = stats(text)
  return v.chars + t(' 个字符 · ', ' chars · ') + v.lines + t(' 行', ' lines')
}
async function add(files: File[], target?: 'first' | 'second') {
  if (
    files.length > (props.tool === 'clean' ? 1 : 2) ||
    files.some((f) => !accepts(props.tool, f) || f.size > 512 * 1024)
  ) {
    notify(
      t(
        '请选择 ' + (props.tool === 'clean' ? '1' : '1–2') + ' 个 UTF-8 文本文件，每个不超过 512 KB',
        'Choose UTF-8 text files of up to 512 KB each.',
      ),
    )
    return
  }
  try {
    const values = await Promise.all(
      files.map(async (file) =>
        new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()),
      ),
    )
    if (
      target === 'second' ||
      (!target && props.tool === 'diff' && a.value && !b.value && values.length === 1)
    )
      b.value = values[0]
    else a.value = values[0]
    if (values.length === 2) b.value = values[1]
  } catch {
    notify(t('无法读取，请确认文件编码为 UTF-8', 'Cannot read file. Check UTF-8 encoding.'))
  }
}
async function copy() {
  try {
    await navigator.clipboard.writeText(output.value)
    notify(t('已复制到剪贴板', 'Copied to clipboard'))
  } catch {
    notify(
      t(
        '无法访问剪贴板，请手动复制或下载',
        'Clipboard unavailable. Copy manually or download the result.',
      ),
    )
  }
}
function save() {
  const result = {
    name: props.tool === 'clean' ? 'cleaned.txt' : 'changes.diff',
    blob: new Blob([output.value], { type: 'text/plain;charset=utf-8' }),
  }
  download(result)
  recordTask({ tool: props.tool, total: 1, count: 1, errors: 0, results: [result] })
}
const second = ref<HTMLInputElement>()
function loadSecond(e: Event) {
  const node = e.target as HTMLInputElement
  if (node.files?.[0]) add([node.files[0]], 'second')
  node.value = ''
}
defineExpose({ add })
onMounted(() => {
  if (props.files.length) add(props.files)
  emit('accepted')
})
onBeforeUnmount(() => {
  if (a.value || b.value)
    park({ kind: 'text', tool: props.tool, a: a.value, b: b.value, options: { ...options } })
})
</script>
<template>
  <ToolHeader :tool="tool" @back="$emit('back')" />
  <div class="text-work card stack">
    <div class="row spread wrap">
      <div class="row actions wrap">
        <FilePicker :tool="tool" small @selected="add($event, 'first')" />
        <button v-if="tool === 'diff'" class="secondary" @click="second?.click()">
          <FileUp />{{ t('导入右侧', 'Load right') }}
        </button>
        <input
          ref="second"
          type="file"
          accept="text/*,.json,.md,.csv,.log"
          hidden
          @change="loadSecond"
        />
        <span class="muted">UTF-8 · ≤ 512 KB</span>
      </div>
      <div class="row actions">
        <button v-if="tool === 'diff'" class="link" @click="[a, b] = [b, a]">
          <ArrowRightLeft />{{ t('交换', 'Swap') }}
        </button>
        <button
          class="link"
          @click="
            () => {
              a = ''
              b = ''
            }
          "
        >
          <Eraser />{{ t('清空', 'Clear') }}
        </button>
      </div>
    </div>
    <div v-if="tool === 'clean'" class="row wrap check-row">
      <label v-for="[key, label] in labels" :key="key" class="check"
        ><input v-model="options[key]" type="checkbox" />{{ tr(label) }}</label
      >
    </div>
    <div class="edit-split">
      <label class="field">
        <span class="row spread"
          >{{ t('原始文本', 'Original') }}<small>{{ count(a) }}</small></span
        >
        <textarea
          v-model="a"
          maxlength="524288"
          :placeholder="t('粘贴文本或拖入文件…', 'Paste text or drop a file…')"
        ></textarea>
      </label>
      <label v-if="tool === 'clean'" class="field">
        <span class="row spread"
          >{{ t('整理结果', 'Result') }}<small>{{ count(cleaned) }}</small></span
        >
        <textarea
          readonly
          :value="cleaned"
          :placeholder="t('整理后的文本会显示在这里', 'Cleaned text will appear here')"
        ></textarea>
      </label>
      <label v-else class="field">
        <span class="row spread"
          >{{ t('修改后文本', 'Updated text') }}<small>{{ count(b) }}</small></span
        >
        <textarea
          v-model="b"
          maxlength="524288"
          :placeholder="t('粘贴另一段文本…', 'Paste the other text here…')"
        ></textarea>
      </label>
    </div>
    <div v-if="tool === 'diff'" class="diff-preview">
      <h3>{{ t('对比结果', 'Changes') }}</h3>
      <p v-if="!a && !b" class="muted">{{ t('输入文本后自动对比', 'Add text to start comparing.') }}</p>
      <p v-else-if="!differences" class="error">
        {{ t('差异过多，请分段对比。', 'Too many changes. Compare smaller sections.') }}
      </p>
      <p v-else-if="equal" class="link">{{ t('两段文本一致', 'The texts match.') }}</p>
      <div v-else class="diff-box">
        <pre
          v-for="(part, i) in differences"
          :key="i"
          :class="{ added: part.added, removed: part.removed }"
          >{{
            part.value
              .replace(/\n$/, '')
              .split('\n')
              .map((line) => (part.added ? '+ ' : part.removed ? '- ' : '  ') + line)
              .join('\n')
          }}</pre>
      </div>
    </div>
    <div class="modal-actions">
      <button class="secondary" :disabled="!output" @click="copy">
        <Copy />{{ t('复制结果', 'Copy result') }}
      </button>
      <button class="primary" :disabled="!output" @click="save">
        <Download />{{ t('下载结果', 'Download') }}
      </button>
    </div>
  </div>
</template>
