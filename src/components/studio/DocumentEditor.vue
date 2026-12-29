<script setup lang="ts">
import { ref, computed, nextTick, shallowRef, watch } from 'vue'
import {
  FileScan,
  ScanText,
  RotateCw,
  RefreshCw,
  ArrowRight,
  Speech,
  Download,
  Undo2,
  Table2,
  FileText,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  Crop,
} from '@lucide/vue'
import { scanPdf } from '../../core/document/scan'
import { documentBlob } from '../../core/document/docx'
import { pageNumbers, grid, editableText, type PageNote } from '../../core/document/pages'
import { fileStem, download } from '../../core/files'
import { packState } from '../../core/packs'
import { busy, t, tr } from '../../state'
import { useStudio, fileUrl, textInput } from './context'
import PackPanel from './PackPanel.vue'
import Modal from '../Modal.vue'
const { d, run, job, open } = useStudio()
const file = d.file!,
  opt = d.scan
const page = computed(() => d.pages[d.current])
const image = fileUrl(() => page.value?.preview)
const review = ref<HTMLElement>()
const replace = ref(false),
  skip = ref(false),
  zoom = ref(false)
const undo = shallowRef<PageNote>()
const crop = ref<{ left: number; top: number; width: number; height: number }>()
const origin = ref<{ left: number; top: number }>()
const name = fileStem(file.name)
const sources = {
  layer: ['文字层', 'Text layer'],
  mixed: ['图文混合', 'Mixed'],
  ocr: ['扫描识别', 'OCR'],
  error: ['待补充', 'Needs input'],
} as const
const missing = computed(() => d.pages.filter((p) => !p.text.trim()).map((p) => p.n))
const text = computed(() => editableText(d.pages))
const invalid = computed(() =>
  d.pages.filter((p) => p.table && p.text.trim() && !grid(p.text)).map((p) => p.n),
)
function start() {
  if (d.pages.length) replace.value = true
  else void process()
}
async function process(one = false) {
  replace.value = false
  skip.value = false
  await run('scan', async (signal, p) => {
    const list = one ? [page.value.n] : pageNumbers(opt.range, d.count)
    const fresh: PageNote[] = list.map((n) => ({
      n,
      text: '',
      source: 'error',
      low: [],
      table: false,
      rotation: 0,
    }))
    let received = 0
    const config = {
      ...opt,
      ...(one ? { mode: 'scan' as const, crop: crop.value, rotation: page.value.rotation } : {}),
    }
    await scanPdf(
      file,
      list,
      config,
      signal,
      (n, f) => {
        job.details =
          t('第 ' + n + ' 页', 'Page ' + n) + ' · ' + (list.indexOf(n) + 1) + ' / ' + list.length
        p('scan', (list.indexOf(n) + f) / list.length)
      },
      (item) => {
        if (signal.aborted) return
        if (one) {
          undo.value = { ...page.value }
          if (!item.text && page.value.text) {
            job.error = 'blank'
            return
          }
          d.pages[d.current] = item
        } else {
          if (!received) {
            d.current = 0
            d.pages = fresh
            undo.value = undefined
          }
          d.pages[received++] = item
        }
      },
    )
    crop.value = undefined
  })
  await nextTick()
  review.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}
function save() {
  if (missing.value.length && !skip.value) return
  void run(
    'docx',
    async (signal, p) => {
      p('docx', 0.3)
      const blob = await documentBlob(d.pages, signal)
      signal.throwIfAborted()
      download({ name: name + '.docx', blob })
    },
    true,
  )
}
function saveText() {
  download({ name: name + '.txt', blob: textInput(text.value, name) })
}
function revert() {
  if (!undo.value) return
  d.pages[d.current] = undo.value
  undo.value = undefined
}
function point(event: PointerEvent) {
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect()
  return {
    left: Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)),
    top: Math.max(0, Math.min(1, (event.clientY - box.top) / box.height)),
  }
}
function startCrop(event: PointerEvent) {
  if (event.button !== 0 || busy.value) return
  const target = event.currentTarget as HTMLElement
  target.setPointerCapture(event.pointerId)
  origin.value = point(event)
  crop.value = undefined
}
function moveCrop(event: PointerEvent) {
  if (!origin.value) return
  const a = origin.value,
    b = point(event)
  crop.value = {
    left: Math.min(a.left, b.left),
    top: Math.min(a.top, b.top),
    width: Math.abs(a.left - b.left),
    height: Math.abs(a.top - b.top),
  }
}
function endCrop() {
  if (crop.value && (crop.value.width < 0.02 || crop.value.height < 0.02)) crop.value = undefined
  origin.value = undefined
}
watch(
  () => d.current,
  () => {
    undo.value = undefined
    crop.value = undefined
  },
)
watch(missing, () => (skip.value = false))
</script>
<template>
  <div class="stack">
    <div class="s-columns">
      <div class="card s-panel stack">
        <div class="row spread wrap">
          <h3><FileScan />{{ t('页面设置', 'Page settings') }}</h3>
          <span class="s-pill">{{ d.count }} {{ t('页', 'pages') }}</span>
        </div>
        <fieldset :disabled="busy" class="stack">
          <label class="field"
            >{{ t('识别页码', 'Pages to read')
            }}<input
              v-model="opt.range"
              :placeholder="t('留空读取全部，或输入 1-3, 6', 'All pages or 1-3, 6')"
          /></label>
          <div class="s-pair">
            <label class="field"
              >{{ t('识别方式', 'Reading mode')
              }}<select v-model="opt.mode">
                <option value="auto">{{ t('自动识别文字与扫描页', 'Automatic') }}</option>
                <option value="scan">{{ t('整页 OCR', 'Full-page OCR') }}</option>
                <option value="columns">{{ t('多栏 OCR', 'Multi-column OCR') }}</option>
                <option value="text">{{ t('仅读取文字层', 'Text layer only') }}</option>
              </select></label
            >
            <label class="field"
              >{{ t('文档语言', 'Language')
              }}<select v-model="opt.language">
                <option value="both">{{ t('简体中文 + 英语', 'Chinese + English') }}</option>
                <option value="chi_sim">{{ t('简体中文', 'Chinese') }}</option>
                <option value="eng">{{ t('英语', 'English') }}</option>
              </select></label
            >
          </div>
          <div class="row spread wrap">
            <label class="row s-checkbox"
              ><input type="checkbox" v-model="opt.deskew" :disabled="opt.mode === 'text'" />{{
                t('自动纠偏', 'Deskew scans')
              }}</label
            >
            <button
              class="link"
              :disabled="opt.mode === 'text'"
              @click="opt.rotation = (opt.rotation + 90) % 360"
            >
              <RotateCw />{{ t('顺时针旋转', 'Rotate clockwise') }} {{ opt.rotation }}°
            </button>
          </div>
          <button class="primary" data-testid="run" :disabled="!packState.ocr.ready" @click="start">
            <ScanText />{{
              d.pages.length ? t('重新读取文档', 'Read document again') : t('开始识别', 'Read document')
            }}
          </button>
        </fieldset>
      </div>
      <aside class="stack">
        <PackPanel id="ocr" />
        <div class="card s-panel stack">
          <h3><FileText />{{ t('可编辑 Word', 'Editable Word') }}</h3>
          <p class="muted">
            {{
              t(
                '每次最多 100 页。保留文字和分页，复杂版式、手写、图表及数字请对照原件复核。',
                'Up to 100 pages per run. Text and page breaks are kept. Review layouts, handwriting, charts and numbers against the original.',
              )
            }}
          </p>
          <p class="hint">
            {{
              t(
                '原页用于校对。导出的正文可以搜索、复制和修改。',
                'The source preview is for proofreading. Exported text is searchable and editable.',
              )
            }}
          </p>
        </div>
      </aside>
    </div>
    <article class="card s-panel stack review" ref="review" v-if="page">
      <div class="row spread wrap">
        <h2>{{ t('原页对照校对', 'Review pages') }}</h2>
        <div class="row s-page-select">
          <button
            class="icon-button"
            :aria-label="t('上一页', 'Previous page')"
            :disabled="busy || !d.current"
            @click="d.current--"
          >
            <ChevronLeft />
          </button>
          <select
            v-model.number="d.current"
            :disabled="busy"
            :aria-label="t('校对页码', 'Review page')"
            data-testid="page"
          >
            <option v-for="(entry, i) in d.pages" :value="i" :key="entry.n">
              {{ t('第 ' + entry.n + ' 页', 'Page ' + entry.n) }}{{ entry.text.trim() ? '' : ' · !' }}
            </option>
          </select>
          <button
            class="icon-button"
            :aria-label="t('下一页', 'Next page')"
            :disabled="busy || d.current === d.pages.length - 1"
            @click="d.current++"
          >
            <ChevronRight />
          </button>
        </div>
      </div>
      <div class="s-pair s-review">
        <div class="stack">
          <div class="s-preview">
            <div
              v-if="image"
              class="s-crop"
              @pointerdown="startCrop"
              @pointermove="moveCrop"
              @pointerup="endCrop"
              @pointercancel="endCrop"
            >
              <img :src="image" :alt="t('原始页面', 'Source page')" draggable="false" />
              <i
                v-if="crop"
                :style="{
                  left: crop.left * 100 + '%',
                  top: crop.top * 100 + '%',
                  width: crop.width * 100 + '%',
                  height: crop.height * 100 + '%',
                }"
              />
            </div>
            <span class="muted" v-else>{{ t('暂无预览', 'Preview unavailable') }}</span>
          </div>
          <div class="row wrap s-actions">
            <button class="text-button" @click="zoom = true" :disabled="!image">
              <ZoomIn />{{ t('放大', 'Zoom') }}
            </button>
            <button
              class="text-button"
              :disabled="busy"
              @click="
                () => {
                  page.rotation = (page.rotation + 90) % 360
                  crop = undefined
                }
              "
            >
              <RotateCw />{{ page.rotation }}°
            </button>
            <button class="link" :disabled="busy || !packState.ocr.ready" @click="process(true)">
              <component :is="crop ? Crop : RefreshCw" />{{
                crop ? t('用选区替换本页', 'Read selection only') : t('重识别本页', 'Retry OCR')
              }}
            </button>
            <button v-if="undo" class="text-button" :disabled="busy" @click="revert">
              <Undo2 />{{ t('撤销重识别', 'Undo OCR') }}
            </button>
          </div>
          <p class="hint">
            {{
              t(
                '拖动框选原页可限定识别区域。重识别使用上方语言和当前旋转角度，可撤销一次。',
                'Drag over the page to select an area. Retry uses the chosen language and rotation. One undo available.',
              )
            }}
          </p>
        </div>
        <div class="stack">
          <div class="row spread wrap">
            <b
              >{{ tr(sources[page.source]) }}
              <small v-if="page.score != null">
                · {{ t('置信度', 'Confidence') }} {{ page.score }}%</small
              ></b
            >
            <label class="row s-checkbox"
              ><input type="checkbox" v-model="page.table" :disabled="busy" /><Table2 />{{
                t('按表格导出', 'Export as table')
              }}</label
            >
          </div>
          <label class="field ocr-text">
            <textarea
              data-testid="page-text"
              v-model="page.text"
              :aria-label="t('校对文字', 'Editable text')"
              :disabled="busy"
              :placeholder="t('可手动输入或重新识别这一页', 'Enter missing text or retry OCR')"
            />
          </label>
          <p class="hint" v-if="page.table">
            {{
              t(
                '每行对应一个表格行。用 | 或制表符分隔列。',
                'One row per line. Separate columns with | or tabs.',
              )
            }}
          </p>
          <p class="s-warning" v-if="page.low.length">
            {{ t('建议核对原文', 'Check the original') }} · {{ page.low.slice(0, 4).join(' / ') }}
          </p>
        </div>
      </div>
      <label class="s-warning row s-checkbox" v-if="missing.length"
        ><input type="checkbox" v-model="skip" />{{
          t('以下页面没有文字，同意跳过后导出', 'Allow export without these empty pages')
        }}
        · {{ missing.join(', ') }}</label
      >
      <p class="error" v-if="invalid.length">
        {{ t('这些页面的表格列数不一致', 'Inconsistent table columns on page') }} ·
        {{ invalid.join(', ') }}
      </p>
      <div class="row spread wrap s-export">
        <button class="link" :disabled="busy || !text" @click="open('tts', [textInput(text, name)])">
          <Speech />{{ t('朗读校对稿', 'Read corrected text') }}<ArrowRight />
        </button>
        <div class="row s-actions wrap">
          <button
            class="secondary"
            :disabled="busy || !text || (!!missing.length && !skip)"
            @click="saveText"
          >
            <Download />TXT
          </button>
          <button
            class="primary"
            data-testid="download"
            :disabled="busy || !text || !!invalid.length || (!!missing.length && !skip)"
            @click="save"
          >
            <Download />{{ t('下载 Word', 'Download Word') }} · DOCX
          </button>
        </div>
      </div>
    </article>
    <Modal
      v-if="replace"
      :title="t('重新识别文档？', 'Read the document again?')"
      @close="replace = false"
    >
      <p>
        {{
          t(
            '这会替换当前全部校对稿。只需重试一页时，请使用原页下方的按钮。',
            'This replaces all current edits. Use Retry OCR below the preview for one page.',
          )
        }}
      </p>
      <div class="row s-confirm">
        <button class="secondary" @click="replace = false">{{ t('取消', 'Cancel') }}</button><button
          class="danger"
          @click="process()"
        >
          {{ t('重新识别', 'Read again') }}
        </button>
      </div>
    </Modal>
    <Modal v-if="zoom" class="s-zoom" :title="t('原始页面', 'Original page')" @close="zoom = false"
      ><img :src="image" alt="PDF"
    /></Modal>
  </div>
</template>
