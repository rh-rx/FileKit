<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import {
  CopyCheck,
  Undo2,
  Redo2,
  FileCheck2,
  AlertTriangle,
  ArrowUp,
  ArrowDown,
  FileText,
  File as FileIcon,
  Trash2,
  Play,
  RotateCcw,
  Download,
  CheckCircle2,
  Files,
  ScanLine,
  FolderOpen,
  Pause,
  Square,
  AlertCircle,
  LoaderCircle,
  SlidersHorizontal,
} from '@lucide/vue'
import { t, busy, flows } from '../state'
import { minFiles, maxFiles, type ToolKey } from '../core/catalog'
import { download, formatSize, type ResultFile } from '../core/files'
import { newStep, type StepKind, type Flow } from '../core/flow'
import { useQueue } from '../useQueue'
import { formatName } from '../core/inspection'
import { reason, exactSize } from '../reviewText'
import type { FileDraft } from '../drafts'
import CheckReport from './CheckReport.vue'
import samplePhoto from '../../docs/sample-photo.png?inline'
import ToolHeader from './ToolHeader.vue'
import FilePicker from './FilePicker.vue'
import StepEditor from './StepEditor.vue'
import PdfEditor from './PdfEditor.vue'
import FlowEditor from './FlowEditor.vue'
import Compare from './Compare.vue'
import PhotoPreview from './PhotoPreview.vue'
import OutputList from './OutputList.vue'

const props = defineProps<{
  tool: ToolKey
  files: File[]
  edit?: { flow: Flow; index: number }
  draft?: FileDraft
}>()
const emit = defineEmits<{ back: []; accepted: []; pending: [File[]] }>()
const id = props.tool
const pdfTool = id === 'merge' || id === 'imgpdf' || id === 'split'
const initial = props.edit?.flow ?? {
  name: t('新工作流', 'New workflow'),
  steps: [newStep(id === 'flow' || pdfTool || id === 'duplicates' ? 'resize' : (id as StepKind))],
}
if (id === 'photo' && initial.steps[0].kind === 'photo')
  Object.assign(initial.steps[0].value, {
    width: 413,
    height: 579,
    format: 'jpeg',
    strip: false,
    keep: true,
  })
const {
  checkingCopies,
  copies,
  scanCopies,
  removeCopies,
  goal,
  problems,
  rejected,
  imageTool,
  focus,
  active,
  source,
  suggested,
  adopt,
  undo,
  canUndo,
  canRedo,
  rows,
  flow,
  pdf,
  naming,
  groups,
  outputs,
  state,
  packaging,
  fraction,
  fault,
  canRun,
  valid,
  many,
  running,
  total,
  complete,
  failures,
  move,
  remove,
  add,
  clear,
  run,
  cancel,
  saveAll,
  togglePause,
} = useQueue(
  id,
  initial,
  props.draft,
  props.edit ? flows.value[props.edit.index] : undefined,
  (items) => emit('pending', items),
)
const comparison = ref<{ file: File; result: ResultFile; outside: boolean }>()
const listMode = ref<'all' | 'pass' | 'unmet' | 'failed'>('all')
const modes = computed(
  () =>
    [
      { id: 'all', label: t('全部', 'All'), n: rows.value.length },
      { id: 'pass', label: t('达标', 'Passed'), n: outputs.value.length },
      { id: 'unmet', label: t('未达标', 'Outside limits'), n: rejected.value.length },
      { id: 'failed', label: t('失败', 'Failed'), n: failures.value },
    ] as const,
)
const showModes = computed(
  () =>
    imageTool &&
    valid.value &&
    rows.value.length > 1 &&
    state.value === 'done' &&
    !!(failures.value || rejected.value.length),
)
const visibleRows = computed(() =>
  rows.value
    .map((row, i) => ({ row, i }))
    .filter(({ row }) => {
      if (!showModes.value || listMode.value === 'all') return true
      if (listMode.value === 'failed') return row.state === 'failed'
      return row.output && (listMode.value === 'unmet') === problems.value.has(row.id)
    }),
)
watch(visibleRows, (shown) => {
  if (!shown.length || !showModes.value) {
    listMode.value = 'all'
    return
  }
  if (!shown.some(({ row }) => row.id === active.value?.id)) focus.value = shown[0].row.id
})
const activeIndex = computed(() =>
  visibleRows.value.findIndex(({ row }) => row.id === active.value?.id),
)
const showReport = computed(
  () =>
    imageTool &&
    active.value &&
    (id === 'photo' || id === 'flow' || id === 'strip' || !!active.value.output),
)
function select(index: number) {
  if (rows.value[index]) focus.value = rows.value[index].id
}
const hint = computed(() => {
  if (id === 'merge' || id === 'split')
    return id === 'merge'
      ? t('至少选择两个 PDF 文件', 'Choose two or more PDF files')
      : t('选择一个 PDF 文件', 'Choose one PDF file')
  if (id === 'rename' || id === 'duplicates')
    return t('支持所有类型的文件和文件夹', 'All file types and folders')
  return 'JPG · PNG · WebP · BMP · AVIF'
})
const buttonLabel = computed(() => {
  if (state.value === 'done') return t('重新处理', 'Run again')
  if (id === 'duplicates') return t('开始检测', 'Find duplicates')
  if (id === 'flow') return t('运行工作流', 'Run workflow')
  if (id === 'imgpdf') return t('生成 PDF', 'Create PDF')
  if (id === 'merge') return t('合并 PDF', 'Merge PDFs')
  if (id === 'split') return t('拆分 PDF', 'Split PDF')
  return t('开始处理', 'Start processing')
})
const sorted = id !== 'duplicates' && id !== 'split'
const downloadedSize = computed(() => outputs.value.reduce((sum, o) => sum + o.blob.size, 0))
function changeInSize(before: number, after: number) {
  if (!before || before === after) return ''
  const delta = ((after - before) / before) * 100
  return (delta > 0 ? '+' : '') + Number(delta.toFixed(1)) + '%'
}
function failedPreview(e: Event) {
  ;(e.target as HTMLImageElement).style.display = 'none'
}
function tryExample() {
  const binary = atob(samplePhoto.slice(samplePhoto.indexOf(',') + 1))
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
  add([new File([bytes], t('示例照片.png', 'Example.png'), { type: 'image/png' })])
}
function jump(selector: string) {
  document.querySelector(selector)?.scrollIntoView({ block: 'start' })
}
watch(
  state,
  (next, old) => {
    if ((next === 'done' || next === 'cancelled') && (old === 'running' || old === 'paused')) {
      const rect = document.querySelector('.result-panel')?.getBoundingClientRect()
      if (rect && (rect.top < 50 || rect.bottom > window.innerHeight)) jump('.result-panel')
    }
  },
  { flush: 'post' },
)
defineExpose({ add })
onMounted(() => {
  add(props.files)
  emit('accepted')
})
</script>
<template>
  <ToolHeader :tool="tool" @back="$emit('back')" />
  <div v-if="rows.length && id === 'photo'" class="mobile-sections row">
    <button @click="jump('.file-list')">{{ t('文件', 'Files') }}</button>
    <button @click="jump('.report')">{{ t('检查', 'Checks') }}</button>
    <button v-if="active?.url" @click="jump('.crop')">{{ t('取景', 'Crop') }}</button>
    <button @click="jump('.controls h3')">{{ t('设置', 'Setup') }}</button>
    <button
      class="good"
      @click="jump(state === 'done' || state === 'cancelled' ? '.result-panel' : '.run-button')"
    >
      {{ state === 'done' ? t('结果', 'Results') : t('处理', 'Run') }}
    </button>
  </div>
  <div class="workspace">
    <section class="input-column stack">
      <div v-if="!rows.length" class="blank-drop card">
        <div v-if="canUndo" class="row actions">
          <button class="link" @click="undo()"><Undo2 />{{ t('撤销移除', 'Undo removal') }}</button>
          <button class="text-button" @click="clear">{{ t('清空', 'Clear') }}</button>
        </div>
        <span class="drop-symbol"><FolderOpen /></span>
        <h2>{{ t('拖入文件到这里', 'Drop files here') }}</h2>
        <p class="muted">{{ hint }}</p>
        <FilePicker :tool="tool" @selected="add" />
        <button v-if="id === 'photo'" class="link photo-example" @click="tryExample">
          {{ t('使用示例照片试一试', 'Try an example photo') }}
        </button>
        <p v-if="maxFiles(tool) > 1" class="hint">
          {{ t('支持批量处理，单次最多 500 个文件', 'Process up to 500 files per batch') }}
        </p>
      </div>
      <template v-else>
        <div class="card file-list">
          <div class="list-heading spread row wrap">
            <h3>
              {{ t('已选文件', 'Files') }} <span class="number">{{ rows.length }}</span><span
                class="muted"
                >{{ formatSize(total) }}</span
              >
            </h3>
            <div v-if="!busy" class="row actions">
              <button
                v-if="canUndo || canRedo"
                class="icon-button"
                :disabled="!canUndo"
                :aria-label="t('撤销', 'Undo')"
                :title="t('撤销调整顺序或移除', 'Undo reordering or removal')"
                @click="undo()"
              >
                <Undo2 />
              </button>
              <button
                v-if="canUndo || canRedo"
                class="icon-button"
                :disabled="!canRedo"
                :aria-label="t('重做', 'Redo')"
                @click="undo(true)"
              >
                <Redo2 />
              </button>
              <button class="text-button" @click="clear">{{ t('清空', 'Clear') }}</button>
              <FilePicker v-if="maxFiles(tool) > 1" :tool="tool" small @selected="add" />
            </div>
          </div>
          <div
            class="copy-check row wrap spread"
            v-if="id === 'photo' && rows.length > 1 && state === 'ready'"
          >
            <template v-if="checkingCopies">
              <span class="row hint"
                ><LoaderCircle class="spin" />{{ t('按内容检查中…', 'Comparing files…') }}</span
              >
              <button class="text-button" @click="cancel">{{ t('取消', 'Cancel') }}</button>
            </template>
            <template v-else-if="copies">
              <span class="hint" :class="copies.size ? 'warn-text' : 'good'">{{
                copies.size
                  ? t(
                      '有 ' + copies.size + ' 份内容重复，保留每组首份',
                      copies.size + ' duplicates. Keep the first of each group.',
                    )
                  : t('未发现内容相同的照片', 'No identical photos found')
              }}</span>
              <button class="link" v-if="copies.size" @click="removeCopies">
                {{ t('从队列移除重复项', 'Remove copies from list') }}
              </button>
            </template>
            <button class="link" v-else @click="scanCopies">
              <CopyCheck />{{ t('检查重复照片', 'Check for duplicate photos') }}
            </button>
          </div>
          <div class="chips batch-modes" v-if="showModes">
            <button
              v-for="mode in modes.filter((m) => m.n)"
              :key="mode.id"
              :aria-pressed="listMode === mode.id"
              @click="listMode = mode.id"
            >
              {{ mode.label }} ({{ mode.n }})
            </button>
          </div>
          <div class="scroll-list">
            <div
              v-for="{ row, i } of visibleRows"
              :key="row.id"
              class="file-row row"
              :class="{
                focused: showReport && rows.length > 1 && active?.id === row.id,
                unmet: problems.has(row.id),
              }"
              @click="imageTool && select(i)"
            >
              <span v-if="row.url" class="thumb"
                ><img :src="row.url" alt="" loading="lazy" @error="failedPreview"
              /></span>
              <span v-else class="thumb"><component :is="pdfTool ? FileText : FileIcon" /></span>
              <div class="file-info">
                <button
                  v-if="imageTool"
                  class="file-focus cut"
                  :aria-pressed="active?.id === row.id"
                  :title="row.file.name"
                  @click.stop="select(i)"
                >
                  {{ row.file.name }}
                </button>
                <b v-else class="cut" :title="row.file.webkitRelativePath || row.file.name">{{
                  row.file.webkitRelativePath || row.file.name
                }}</b>
                <small v-if="copies?.has(i)" class="warn-text">{{
                  t('与第 ' + copies.get(i) + ' 份内容相同', 'Same as file ' + copies.get(i))
                }}</small>
                <span class="row file-size">
                  {{ formatSize(row.file.size) }}
                  <template v-if="row.output?.width">
                    → {{ formatSize(row.output.blob.size) }}
                    <span :class="{ good: row.output.blob.size < row.file.size }">{{
                      changeInSize(row.file.size, row.output.blob.size)
                    }}</span>
                  </template>
                </span>
                <small
                  v-if="naming[i] || row.output"
                  class="cut"
                  :class="problems.has(row.id) ? 'warn-text' : 'good'"
                  :title="row.output?.name || naming[i]"
                  >→ {{ row.output?.name || naming[i] }}
                  <span v-if="row.output?.width">
                    · {{ row.output.width }} × {{ row.output.height }}</span
                  ></small
                >
                <template v-if="row.output?.facts && valid">
                  <small class="review-line" :class="problems.has(row.id) ? 'warn-text' : 'good'">
                    <b>{{
                      problems.has(row.id) ? t('未达标', 'Outside limits') : t('已达标', 'Passed')
                    }}</b>
                    · {{ formatName(row.output.facts.format) }} ·
                    {{ exactSize(row.output.facts.bytes) }}
                    {{ row.output.kept ? t(' · 保留原件', ' · Original kept') : '' }}
                  </small>
                  <small class="warn-text" v-for="issue in problems.get(row.id)" :key="issue">{{
                    reason(issue, row.output.facts, goal)
                  }}</small>
                  <button v-if="!busy && suggested(row)" class="link alt-action" @click="adopt(row)">
                    {{ t('改用已达标的 ', 'Use compliant ')
                    }}{{ formatName(suggested(row)!.facts!.format) }} ·
                    {{ exactSize(suggested(row)!.blob.size) }}
                  </button>
                  <button
                    v-if="!busy && problems.has(row.id) && rejected.length > 1"
                    class="text-button warn-text"
                    @click="download(row.output)"
                  >
                    {{ t('仍下载此结果', 'Download this file anyway') }}
                  </button>
                </template>
                <small v-if="row.error" class="error">{{ row.error }}</small>
              </div>
              <div class="file-actions row" @click.stop>
                <LoaderCircle v-if="row.state === 'running'" class="spin" />
                <AlertCircle v-else-if="row.state === 'failed'" class="error" />
                <CheckCircle2 v-else-if="row.state === 'done' && !row.output" class="good" />
                <template v-if="row.output">
                  <button
                    v-if="row.output.width"
                    class="icon-button"
                    :aria-label="t('对比', 'Compare')"
                    :title="t('对比', 'Compare')"
                    @click="
                      comparison = {
                        file: row.file,
                        result: row.output,
                        outside: problems.has(row.id) || !valid,
                      }
                    "
                  >
                    <ScanLine />
                  </button>
                  <button
                    v-if="valid && !problems.has(row.id)"
                    class="icon-button good"
                    :aria-label="t('下载', 'Download')"
                    :title="t('下载', 'Download')"
                    @click="download(row.output)"
                  >
                    <Download />
                  </button>
                </template>
                <template v-if="!busy">
                  <template v-if="sorted && rows.length > 1 && !row.output">
                    <button
                      class="icon-button"
                      :aria-label="t('上移', 'Move up')"
                      :disabled="!i"
                      @click="move(i, -1)"
                    >
                      <ArrowUp />
                    </button>
                    <button
                      class="icon-button"
                      :aria-label="t('下移', 'Move down')"
                      :disabled="i === rows.length - 1"
                      @click="move(i, 1)"
                    >
                      <ArrowDown />
                    </button>
                  </template>
                  <button
                    class="icon-button remove"
                    :aria-label="t('移除', 'Remove')"
                    @click="remove(i)"
                  >
                    <Trash2 />
                  </button>
                </template>
              </div>
            </div>
          </div>
        </div>
        <CheckReport
          v-if="showReport && active"
          :row="active"
          :goal="goal"
          :valid="valid"
          :issues="problems.get(active.id)"
          :photo="id === 'photo' || flow.steps.some((s) => s.kind === 'photo')"
        />
        <PhotoPreview
          v-if="id === 'photo' && flow.steps[0].kind === 'photo' && active?.url"
          v-model="active.crop"
          :url="active.url"
          :photo="flow.steps[0].value"
          :count="visibleRows.length"
          :index="activeIndex"
          @select="select(visibleRows[$event].i)"
        />
        <div v-if="id === 'duplicates' && state === 'done' && !fault" class="card box stack">
          <h3>
            {{
              groups.length
                ? t(
                    '找到 ' + groups.length + ' 组重复文件',
                    'Found ' + groups.length + ' duplicate groups',
                  )
                : t('没有发现重复文件', 'No duplicates found')
            }}
          </h3>
          <p v-if="groups.length" class="muted">
            {{ t('保留每组第一份，预计减少 ', 'Keeping the first file of each group saves ')
            }}{{ formatSize(total - downloadedSize) }}
          </p>
          <div v-for="(group, k) in groups" :key="k" class="duplicate-group">
            <div v-for="(index, n) of group" :key="index" class="row spread">
              <span class="cut">{{
                rows[index].file.webkitRelativePath || rows[index].file.name
              }}</span>
              <b :class="{ good: !n }">{{ n ? t('重复', 'Duplicate') : t('保留', 'Keep') }}</b>
            </div>
          </div>
        </div>
        <div v-if="(pdfTool || id === 'duplicates') && outputs.length" class="card box">
          <h3>
            {{ t('输出文件', 'Results') }} <span class="number">{{ outputs.length }}</span>
          </h3>
          <OutputList :items="outputs" />
        </div>
      </template>
    </section>
    <aside class="card controls stack">
      <h3 class="row">
        <SlidersHorizontal />{{
          id === 'photo' ? t('填写报名要求', 'Photo requirements') : t('处理设置', 'Settings')
        }}
      </h3>
      <p v-if="id === 'photo'" class="hint">
        {{
          t(
            '以下为可修改的示例，提交前请核对接收方要求。',
            'These are examples. Match them to the recipient’s requirements.',
          )
        }}
      </p>
      <fieldset :disabled="busy">
        <PdfEditor
          v-if="id === 'merge' || id === 'split' || id === 'imgpdf'"
          v-model="pdf"
          :tool="id"
        />
        <FlowEditor v-else-if="id === 'flow'" v-model="flow" v-model:source="source" />
        <div v-else-if="id === 'duplicates'" class="stack">
          <p class="muted">
            {{
              t(
                '按内容逐字节确认完全重复的文件，文件名不同也能检测。不会删除原文件。',
                'Compares file contents byte for byte, regardless of names. Originals are never deleted.',
              )
            }}
          </p>
          <p class="hint">
            {{
              t(
                '可下载去重后的副本。每组保留第一份，重名文件自动编号。',
                'Download a deduplicated copy. The first file of each group is kept. Name collisions are numbered.',
              )
            }}
          </p>
        </div>
        <StepEditor v-else v-model="flow.steps[0]" :standalone="id === 'photo'" />
      </fieldset>
      <div v-if="!valid" class="error hint">
        {{
          t(
            '请检查参数是否填写完整，数值应为范围内的整数。',
            'Check missing fields and enter valid whole numbers.',
          )
        }}
      </div>
      <p v-else-if="rows.length && rows.length < minFiles(tool)" class="hint">
        {{ t('请再添加至少一个文件。', 'Please add at least one more file.') }}
      </p>
      <div v-if="running" class="stack">
        <div class="row spread muted">
          <b>{{
            state === 'paused'
              ? t('当前文件结束后暂停', 'Pausing between files')
              : t('正在处理', 'Processing')
          }}</b><span>{{ Math.round(fraction * 100) }}%</span>
        </div>
        <progress max="1" :value="fraction"></progress>
        <div class="columns">
          <button v-if="many && rows.length > 1" class="secondary" @click="togglePause">
            <component :is="state === 'paused' ? Play : Pause" />{{
              state === 'paused' ? t('继续', 'Resume') : t('暂停', 'Pause')
            }}
          </button>
          <button class="danger" @click="cancel"><Square />{{ t('取消任务', 'Cancel') }}</button>
        </div>
      </div>
      <template v-else>
        <div
          v-if="state === 'done' || state === 'cancelled'"
          class="result-panel stack"
          aria-live="polite"
        >
          <b :class="{ good: complete > 0 && !rejected.length }"
            >{{ state === 'cancelled' ? t('任务已取消', 'Cancelled') : t('处理完成', 'Finished') }} ·
            {{ complete }} / {{ rows.length }}</b
          >
          <div class="review-counts row wrap" v-if="valid && imageTool && complete">
            <span class="pill pass"><FileCheck2 />{{ t('达标', 'Passed') }} {{ outputs.length }}</span>
            <span v-if="rejected.length" class="pill warn"
              ><AlertTriangle />{{ t('未达标', 'Outside limits') }} {{ rejected.length }}</span
            >
          </div>
          <span v-if="fault" class="error">{{ fault }}</span>
          <span v-else-if="failures" class="error"
            >{{ failures }}{{ t(' 个文件失败', ' failed') }}</span
          >
          <span v-if="outputs.length && valid" class="hint"
            >{{ outputs.length }}{{ t(' 个输出文件', ' output files') }} ·
            {{ formatSize(downloadedSize) }}</span
          >
          <span v-if="outputs.length > 1" class="hint">{{
            t(
              'ZIP 在同一目录导出，重名文件自动编号。',
              'ZIP files are exported into one folder. Duplicate names are numbered.',
            )
          }}</span>
          <button v-if="outputs.length && valid" class="primary" :disabled="busy" @click="saveAll()">
            <LoaderCircle v-if="packaging" class="spin" /><Download v-else />
            {{
              packaging
                ? t('正在打包', 'Packaging')
                : id === 'duplicates'
                  ? t('下载去重结果', 'Download unique files')
                  : imageTool && (rejected.length || id === 'photo' || id === 'flow')
                    ? outputs.length === 1
                      ? t('下载达标文件', 'Download passed file')
                      : t('打包下载达标文件 ZIP', 'Download passed files (ZIP)')
                    : outputs.length === 1
                      ? t('下载结果', 'Download result')
                      : t('打包下载 ZIP', 'Download ZIP')
            }}
          </button>
          <div v-if="valid && rejected.length" class="warning-box rejected-panel stack">
            <b>{{ t('未达标结果已单独保留', 'Files outside the limits are separate') }}</b>
            <p>
              {{
                t(
                  '请按列表中的原因调整设置。若要求允许，可换用其他格式或放宽大小上限。',
                  'Check the reasons in the list and adjust the settings if permitted.',
                )
              }}
            </p>
            <button class="secondary retry-unmet" :disabled="!canRun" @click="run('unmet')">
              <RotateCcw />{{ t('仅重试未达标项', 'Retry unmet only') }}
            </button>
            <button
              class="text-button warn-text outside-download"
              :disabled="busy"
              @click="saveAll(true)"
            >
              <Download />{{ t('仍下载原结果', 'Download anyway')
              }}{{ rejected.length > 1 ? ' ZIP' : '' }} ({{ rejected.length }})
            </button>
          </div>
          <button v-if="failures && many" :disabled="!canRun" class="secondary" @click="run('failed')">
            <RotateCcw />{{ t('重试失败项', 'Retry failed') }}
          </button>
        </div>
        <button
          class="run-button"
          :class="outputs.length ? 'secondary' : 'primary'"
          :disabled="!canRun"
          @click="run()"
        >
          <component :is="state === 'done' ? RotateCcw : Play" />{{ buttonLabel }}
        </button>
      </template>
      <p class="hint row output-note">
        <Files />{{ t('结果单独下载，原文件保持不变', 'Exports copies and preserves originals') }}
      </p>
    </aside>
  </div>
  <Compare
    v-if="comparison"
    :file="comparison.file"
    :result="comparison.result"
    :outside="comparison.outside"
    @close="comparison = undefined"
  />
</template>
