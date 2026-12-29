<script setup lang="ts">
import { shallowRef } from 'vue'
import { ArrowRight, Trash2 } from '@lucide/vue'
import { t, tr } from '../state'
import { drafts, dispose, type Draft } from '../drafts'
import { getTool } from '../core/catalog'
import ToolIcon from './ToolIcon.vue'
import Modal from './Modal.vue'
const emit = defineEmits<{ resume: [Draft]; close: [] }>()
const removing = shallowRef<Draft>()
function discard() {
  if (removing.value) dispose(removing.value)
  removing.value = undefined
  if (!drafts.value.length) emit('close')
}
</script>
<template>
  <Modal :title="t('会话草稿', 'Session drafts')" @close="$emit('close')">
    <p class="muted">
      {{
        t(
          '文件和进度暂存在此标签页。刷新或关闭后清空。',
          'Files and progress are only kept until you close or reload this tab.',
        )
      }}
    </p>
    <div class="draft-list">
      <div v-for="(item, i) in drafts" :key="i" class="row">
        <ToolIcon :id="item.tool" />
        <section>
          <b class="cut">{{
            item.kind === 'files' && item.tool === 'flow'
              ? item.flow.name
              : tr(getTool(item.tool).title)
          }}</b>
          <span class="hint cut">{{
            item.kind === 'studio'
              ? item.data.file?.name || item.data.text.length + t(' 个字符', ' chars')
              : item.kind === 'text'
                ? item.a.length + item.b.length + t(' 个字符', ' chars')
                : item.kind === 'video'
                  ? item.file.name
                  : item.rows.length
                    ? item.rows[0].file.name + ' · ' + item.rows.length + t(' 份', ' files')
                    : t('未添加文件', 'No files')
          }}</span>
        </section>
        <button
          v-if="removing !== item"
          class="icon-button remove"
          :aria-label="t('移除草稿', 'Discard draft')"
          @click="removing = item"
        >
          <Trash2 />
        </button>
        <button v-if="removing !== item" class="link" @click="emit('resume', item)">
          {{ t('继续', 'Resume') }}<ArrowRight />
        </button>
        <template v-else
          ><button class="text-button" @click="removing = undefined">{{ t('取消', 'Cancel') }}</button
          ><button class="text-button error" @click="discard">
            {{ t('确认移除', 'Discard') }}
          </button></template
        >
      </div>
    </div>
  </Modal>
</template>
