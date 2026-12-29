import { computed, ref, shallowRef, watch, onBeforeUnmount } from 'vue'
import { park, type FileDraft } from './drafts'
import { criteria, review, validRequirements, type Issue } from './core/inspection'
import type { Crop } from './core/flow'
import { busy, notify, recordTask, t } from './state'
import { errorText } from './errors'
import { accepts, minFiles, maxFiles, imagePattern, type ToolKey } from './core/catalog'
import { uniqueName, renameAll, type ResultFile } from './core/files'
import { Executor, saveResults } from './core/processor'
import { type Flow, copyFlow, validStep, intIn } from './core/flow'
import { type PdfOptions } from './core/pdf'

export type Row = {
  id: number
  file: File
  url?: string
  output?: ResultFile
  alternative?: ResultFile
  crop: Crop
  renderedCrop?: string
  state: 'ready' | 'running' | 'done' | 'failed'
  error?: string
}
export type QueueState = 'ready' | 'running' | 'paused' | 'done' | 'cancelled'
function preview(file: File) {
  return (imagePattern.test(file.name) || /^image\/(jpeg|png|avif|webp|bmp)$/.test(file.type)) &&
    file.size <= 40 * 1024 ** 2
    ? URL.createObjectURL(file)
    : undefined
}
export function useQueue(
  tool: ToolKey,
  initial: Flow,
  draft?: FileDraft,
  saved?: Flow,
  defer?: (items: File[]) => void,
) {
  const flow = ref<Flow>(copyFlow(draft?.flow ?? initial))
  const source = shallowRef(draft?.source ?? saved)
  const pdf = ref<PdfOptions>(
    draft?.pdf ?? {
      name: tool === 'imgpdf' ? 'Images.pdf' : 'Merged.pdf',
      paper: 'auto',
      margin: 0,
      split: 'pages',
      ranges: '',
      groupSize: 2,
    },
  )
  const hasDraft = !!draft
  const initialPdf = JSON.stringify(pdf.value)
  let cleared = false
  const rows = ref<Row[]>((draft?.rows ?? []).map((row) => ({ ...row, url: preview(row.file) })))
  const focus = ref(draft?.focus ?? 0)
  const active = computed(() => rows.value.find((r) => r.id === focus.value) ?? rows.value[0])
  const combined = shallowRef<ResultFile[]>(draft?.combined ?? [])
  const groups = ref<number[][]>(draft?.groups ?? [])
  const state = ref<QueueState>(draft?.state ?? 'ready')
  const fraction = ref(0)
  const fault = ref(draft?.fault ?? '')
  const packaging = ref(false)
  const files = computed(() => rows.value.map((row) => row.file))
  const total = computed(() => files.value.reduce((sum, f) => sum + f.size, 0))
  const many = tool !== 'duplicates' && tool !== 'imgpdf' && tool !== 'merge' && tool !== 'split'
  const imageTool = many && tool !== 'rename'
  const goal = computed(() => criteria(flow.value))
  const problems = computed(() => {
    const map = new Map<number, Issue[]>()
    if (imageTool)
      for (const r of rows.value) {
        const result = r.output
        if (!result) continue
        const issues: Issue[] = result.facts
          ? review(result.facts, goal.value, result.name)
          : ['unknown']
        if (tool === 'photo' && r.renderedCrop !== JSON.stringify(r.crop)) issues.push('crop')
        if (goal.value.removeMetadata && result.kept && !issues.includes('metadata'))
          issues.push('privacy')
        if (issues.length) map.set(r.id, issues)
      }
    return map
  })
  function suggested(row: Row) {
    const alt = row.alternative
    if (
      !alt?.facts ||
      !problems.value.has(row.id) ||
      review(alt.facts, goal.value, alt.name).length ||
      (alt.kept && goal.value.removeMetadata)
    )
      return undefined
    return alt
  }
  const outputs = computed(() =>
    many
      ? rows.value.flatMap((r) => (r.output && !problems.value.has(r.id) ? [r.output] : []))
      : combined.value,
  )
  const rejected = computed(() =>
    rows.value.flatMap((r) => (r.output && problems.value.has(r.id) ? [r.output] : [])),
  )
  const running = computed(() => state.value === 'running' || state.value === 'paused')
  const complete = computed(() => rows.value.filter((row) => row.state === 'done').length)
  const failures = computed(() => rows.value.filter((r) => r.state === 'failed').length)
  const naming = computed(() => {
    const step = flow.value.steps[0]
    if (tool !== 'rename' || step?.kind !== 'rename' || !validStep(step)) return []
    return renameAll(files.value, step.value)
  })
  const stepsValid = computed(() => flow.value.steps.length > 0 && flow.value.steps.every(validStep))
  const valid = computed(() => {
    if (tool === 'split')
      return (
        pdf.value.split === 'pages' ||
        (pdf.value.split === 'range'
          ? pdf.value.ranges.trim() !== ''
          : intIn(pdf.value.groupSize, 1, 5000))
      )
    if (tool === 'imgpdf') return intIn(pdf.value.margin, 0, 80)
    return (
      !many ||
      (stepsValid.value && (!flow.value.requirements || validRequirements(flow.value.requirements)))
    )
  })
  const canRun = computed(() => !busy.value && rows.value.length >= minFiles(tool) && valid.value)
  let nextId = 1 + Math.max(-1, ...rows.value.map((r) => r.id))
  const undoStack = shallowRef<Row[][]>([])
  const redoStack = shallowRef<Row[][]>([])
  const canUndo = computed(() => undoStack.value.length > 0)
  const canRedo = computed(() => redoStack.value.length > 0)
  function remember() {
    return rows.value.map(({ id, file, crop }) => ({
      id,
      file,
      crop: { ...crop },
      state: 'ready' as const,
    }))
  }
  function capture() {
    undoStack.value = [...undoStack.value.slice(-14), remember()]
    redoStack.value = []
  }
  function undo(redo = false) {
    if (busy.value) return
    const [from, to] = redo ? [redoStack, undoStack] : [undoStack, redoStack]
    const before = from.value.at(-1)
    if (!before) return
    to.value = [...to.value, remember()]
    from.value = from.value.slice(0, -1)
    rows.value.forEach(revoke)
    rows.value = before.map((row) => ({ ...row, url: preview(row.file) }))
    reset()
  }
  let runner: Executor | undefined
  let resume: (() => void) | undefined
  const checkingCopies = ref(false)
  const copies = shallowRef<Map<number, number>>()
  // Only compare the inputs on explicit request. No file is deleted from disk.
  async function scanCopies() {
    if (busy.value || rows.value.length < 2 || tool !== 'photo') return
    const current = (runner = new Executor())
    checkingCopies.value = busy.value = true
    try {
      const reply = await current.execute({ type: 'duplicates', files: files.value })
      if (current.stopped) return
      const repeated = new Map<number, number>()
      for (const group of reply.groups ?? []) {
        for (const index of group.slice(1)) repeated.set(index, group[0] + 1)
      }
      copies.value = repeated
    } catch (e) {
      if (!current.stopped) notify(errorText(e))
    } finally {
      current.stop()
      runner = undefined
      checkingCopies.value = busy.value = false
    }
  }
  function removeCopies() {
    const repeated = copies.value
    if (busy.value || !repeated?.size) return
    capture()
    rows.value = rows.value.filter((row, i) => {
      if (!repeated.has(i)) return true
      revoke(row)
      return false
    })
    reset()
  }

  function reset() {
    if (running.value) return
    fraction.value = 0
    state.value = 'ready'
    groups.value = []
    copies.value = undefined
    combined.value = []
    fault.value = ''
    for (const row of rows.value) {
      row.state = 'ready'
      row.error = undefined
      row.output = undefined
      row.alternative = undefined
      row.renderedCrop = undefined
    }
  }
  // Changing a constraint rechecks existing exports immediately. Editing the actual
  // processing steps invalidates old exports, except for a photo or compression batch.
  watch(
    () =>
      JSON.stringify([
        pdf.value,
        tool === 'photo'
          ? null
          : tool === 'compress' &&
              flow.value.steps[0].kind === 'compress' &&
              flow.value.steps[0].value.mode === 'size'
            ? { mode: 'size', shrink: flow.value.steps[0].value.shrink }
            : flow.value.steps,
      ]),
    () => {
      if (state.value !== 'ready') reset()
    },
  )
  function record() {
    if (!complete.value && !failures.value) return
    recordTask({
      tool,
      total: rows.value.length,
      count: complete.value,
      errors: failures.value,
      rejected: rejected.value.length,
      results: outputs.value.map((r) => ({ ...r })),
      label: tool === 'flow' ? flow.value.name : undefined,
    })
  }
  function adopt(row: Row) {
    const alt = suggested(row)
    if (busy.value || !valid.value || !alt) return
    const used = new Set(
      rows.value.flatMap((r) => (r.id !== row.id && r.output ? [r.output.name.toLowerCase()] : [])),
    )
    row.output = { ...alt, name: uniqueName(alt.name, used) }
    row.alternative = undefined
    record()
  }

  function revoke(row: Row) {
    if (row.url) URL.revokeObjectURL(row.url)
  }
  function clear() {
    if (busy.value) return
    rows.value.forEach(revoke)
    rows.value = []
    undoStack.value = []
    redoStack.value = []
    cleared = true
    reset()
  }
  function remove(index: number) {
    if (busy.value) return
    capture()
    revoke(rows.value[index])
    rows.value.splice(index, 1)
    reset()
  }
  function move(index: number, dir: number) {
    if (busy.value || index + dir < 0 || index + dir >= rows.value.length) return
    capture()
    rows.value.splice(index + dir, 0, rows.value.splice(index, 1)[0])
    reset()
  }
  function add(items: File[]) {
    if (busy.value || !items.length) return
    const candidates = items.filter((file) => accepts(tool, file))
    const limit = maxFiles(tool)
    if (!candidates.length) {
      notify(t('格式不匹配，请查看支持的文件类型', 'No supported files found.'))
      return
    }
    if (candidates.length + (limit === 1 ? 0 : rows.value.length) > limit) {
      notify(t('本工具一次最多处理 ' + limit + ' 个文件', 'Maximum ' + limit + ' files at a time.'))
      return
    }
    if (candidates.length !== items.length) {
      defer?.(items.filter((file) => !accepts(tool, file)))
      notify(t('已将其余类型的文件放入待处理列表', 'Other file types were kept in the pending list.'))
    }
    if (limit === 1) clear()
    else {
      if (rows.value.length) capture()
      reset()
    }
    cleared = false
    for (const file of candidates) {
      rows.value.push({
        id: nextId++,
        file,
        url: preview(file),
        crop: { x: 50, y: 50, zoom: 100 },
        state: 'ready',
      })
    }
  }
  function togglePause() {
    if (state.value === 'paused') {
      state.value = 'running'
      resume?.()
    } else state.value = 'paused'
  }
  function cancel() {
    runner?.stop()
    resume?.()
  }
  async function saveAll(outside = false) {
    const selected = outside ? rejected.value : outputs.value
    if (busy.value || !valid.value || !selected.length) return
    busy.value = packaging.value = true
    try {
      await saveResults(selected)
    } catch (e) {
      notify(errorText(e))
    } finally {
      busy.value = packaging.value = false
    }
  }
  async function run(retry?: 'failed' | 'unmet') {
    if (!canRun.value) return
    if (!retry) reset()
    const current = (runner = new Executor())
    const snapshot = copyFlow(flow.value)
    const config: PdfOptions = { ...pdf.value }
    const batch = files.value
    busy.value = true
    state.value = 'running'
    fault.value = ''
    fraction.value = 0
    try {
      if (many) {
        const targets = rows.value
          .map((row, i) => ({ row, i }))
          .filter(
            ({ row }) =>
              !retry || (retry === 'failed' ? row.state === 'failed' : problems.value.has(row.id)),
          )
        const updating = new Set(targets.map(({ row }) => row.id))
        const names = new Set(
          rows.value.flatMap((r) =>
            r.output && !updating.has(r.id) ? [r.output.name.toLowerCase()] : [],
          ),
        )
        const target = imageTool ? criteria(snapshot) : undefined
        let finished = 0
        for (const { row, i } of targets) {
          if ((state.value as string) === 'paused') await new Promise<void>((done) => (resume = done))
          resume = undefined
          if (current.stopped) break
          row.state = 'running'
          row.error = undefined
          try {
            const reply = await current.execute({
              type: 'steps',
              file: row.file,
              index: i,
              steps:
                tool === 'photo'
                  ? snapshot.steps.map((step) =>
                      step.kind === 'photo' ? { ...step, value: { ...step.value, ...row.crop } } : step,
                    )
                  : snapshot.steps,
              goal: target,
            })
            if (current.stopped) break
            const result = reply.results[0]
            result.name = uniqueName(result.name, names)
            row.output = result
            row.alternative = reply.alternative
            row.renderedCrop = JSON.stringify(row.crop)
            row.state = 'done'
          } catch (e) {
            if (current.stopped) break
            row.output = undefined
            row.alternative = undefined
            row.error = errorText(e)
            row.state = 'failed'
          }
          fraction.value = ++finished / targets.length
        }
      } else {
        rows.value.forEach((r) => (r.state = 'running'))
        const reply = await current.execute(
          tool === 'split'
            ? { type: 'split', file: batch[0], config }
            : tool === 'duplicates'
              ? { type: 'duplicates', files: batch }
              : { type: tool, files: batch, config },
          (p) => (fraction.value = p),
        )
        if (!current.stopped) {
          if (tool === 'duplicates') {
            groups.value = reply.groups ?? []
            const skip = new Set(groups.value.flatMap((g) => g.slice(1)))
            const used = new Set<string>()
            combined.value = batch.flatMap((file, i) =>
              skip.has(i) ? [] : [{ name: uniqueName(file.name, used), blob: file }],
            )
          } else combined.value = reply.results
          rows.value.forEach((r) => (r.state = 'done'))
        }
      }
    } catch (e) {
      if (!current.stopped) {
        fault.value = errorText(e)
        rows.value.forEach((row) => {
          if (row.state === 'running') row.state = 'failed'
        })
      }
    } finally {
      if (current.stopped) {
        state.value = 'cancelled'
        rows.value.forEach((row) => {
          if (row.state === 'running') row.state = 'ready'
        })
      } else {
        state.value = 'done'
        fraction.value = 1
      }
      current.stop()
      runner = undefined
      busy.value = false
      record()
    }
  }
  onBeforeUnmount(() => {
    cancel()
    rows.value.forEach(revoke)
    if (
      rows.value.length ||
      (!cleared &&
        (JSON.stringify(flow.value) !== JSON.stringify(initial) ||
          JSON.stringify(pdf.value) !== initialPdf ||
          hasDraft ||
          (tool === 'flow' && !source.value)))
    ) {
      park({
        kind: 'files',
        tool,
        rows: rows.value.map((row) => ({ ...row, url: undefined })),
        flow: flow.value,
        pdf: pdf.value,
        source: source.value,
        combined: combined.value,
        groups: groups.value,
        fault: fault.value,
        state: state.value,
        focus: active.value?.id ?? 0,
      })
    }
  })
  return {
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
  }
}
