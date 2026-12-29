<script setup lang="ts">
import { ref } from 'vue'
import { Download, History, Trash2, ArrowRight } from '@lucide/vue'
import { history, t, tr, notify, busy } from '../state'
import { getTool, isStudio, isVideoTool, type ToolKey } from '../core/catalog'
import { saveResults } from '../core/processor'
import { errorText } from '../errors'
import type { ResultFile } from '../core/files'
import Modal from './Modal.vue'
import ToolIcon from './ToolIcon.vue'
import OutputList from './OutputList.vue'
const listing = ref<ResultFile[]>([])
defineEmits<{ open: [ToolKey | 'home' | 'flows'] }>()
const confirm = ref(false)
async function save(files: ResultFile[]) {
  busy.value = true
  try {
    await saveResults(files)
  } catch (e) {
    notify(errorText(e))
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <div class="section-title row spread">
    <div>
      <h1>{{ t('任务记录', 'History') }}</h1>
      <p>
        {{
          t(
            '仅保留本次会话最近 30 个任务。刷新或关闭页面前，请下载所需结果。',
            'Last 30 tasks in this session. Download your results before reloading or closing.',
          )
        }}
      </p>
    </div>
    <button v-if="history.length" class="secondary" :disabled="busy" @click="confirm = true">
      <Trash2 />{{ t('清空记录', 'Clear history') }}
    </button>
  </div>
  <div v-if="history.length" class="stack">
    <article v-for="task in history" :key="task.id" class="card record row">
      <ToolIcon :id="task.tool" />
      <div class="record-body">
        <h3 class="cut">{{ task.label || tr(getTool(task.tool).title) }}</h3>
        <p class="muted">
          {{ new Date(task.id).toLocaleTimeString() }} · {{ task.count }} / {{ task.total }}
          {{ t('已完成', 'completed')
          }}{{ task.errors ? t(' · ' + task.errors + ' 个失败', ' · ' + task.errors + ' failed') : '' }}
        </p>
        <small class="hint" v-if="isVideoTool(task.tool)">{{
          t('视频工具仅保留任务记录，不缓存成品。', 'Video tools keep the task summary only.')
        }}</small>
        <small class="hint" v-if="isStudio(task.tool)">{{
          t('仅保留任务摘要，不缓存成品或文字。', 'Only the task summary is retained.')
        }}</small>
        <small class="warn-text" v-if="task.rejected && isStudio(task.tool)">{{
          t('输出超过大小上限', 'Output exceeded the size limit')
        }}</small>
        <small class="warn-text" v-else-if="task.rejected">{{
          t(
            task.rejected + ' 个未达标，已从下载中排除',
            task.rejected + ' outside the limits, excluded from download',
          )
        }}</small>
      </div>
      <div class="row actions">
        <button v-if="task.results.length > 1" class="link" @click="listing = task.results">
          {{ t('文件列表', 'View files') }}
        </button>
        <button v-if="task.results.length" class="primary" :disabled="busy" @click="save(task.results)">
          <Download />{{
            task.results.length === 1 ? t('下载', 'Download') : t('打包下载', 'Download ZIP')
          }}
        </button>
        <button
          class="secondary"
          :disabled="busy"
          @click="$emit('open', task.tool === 'flow' ? 'flows' : task.tool)"
        >
          {{ t('打开工具', 'Open tool') }}<ArrowRight />
        </button>
      </div>
    </article>
    <p class="muted">
      {{
        t(
          '历史下载最多缓存约 200 MB，较早的大文件可能不再提供下载。',
          'Previous downloads are limited to about 200 MB. Older large files may be unavailable.',
        )
      }}
    </p>
  </div>
  <div v-else class="empty card">
    <History />
    <h2>{{ t('还没有任务记录', 'No tasks yet') }}</h2>
    <p>
      {{
        t('完成任务后可以在这里再次下载结果', 'Return here after processing to download results again.')
      }}
    </p>
    <button class="secondary" @click="$emit('open', 'home')">
      {{ t('浏览工具', 'Browse tools') }}
    </button>
  </div>
  <Modal v-if="listing.length" :title="t('文件列表', 'View files')" @close="listing = []"
    ><OutputList :items="listing"
  /></Modal>
  <Modal v-if="confirm" :title="t('清空任务记录', 'Clear history')" @close="confirm = false">
    <p class="muted">
      {{
        t(
          '清空后将无法再次下载本页结果，原文件不受影响。',
          'These downloads will be unavailable. Your original files are unaffected.',
        )
      }}
    </p>
    <div class="modal-actions">
      <button class="secondary" @click="confirm = false">{{ t('取消', 'Cancel') }}</button><button
        class="danger"
        @click="
          () => {
            confirm = false
            history = []
          }
        "
      >
        {{ t('确认清空', 'Clear history') }}
      </button>
    </div>
  </Modal>
</template>
