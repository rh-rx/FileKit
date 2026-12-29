<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { ChevronDown, FolderOpen, FilePlus2, Upload, Plus } from '@lucide/vue'
import { t } from '../state'
import { fileAccept, maxFiles, isVideoTool, type ToolKey } from '../core/catalog'
defineProps<{ tool?: ToolKey; small?: boolean }>()
const emit = defineEmits<{ selected: [File[]] }>()
const popup = ref(false),
  button = ref<HTMLDivElement>()
const file = ref<HTMLInputElement>(),
  folder = ref<HTMLInputElement>()
function handle(event: Event) {
  const input = event.target as HTMLInputElement
  if (input.files?.length) emit('selected', Array.from(input.files))
  input.value = ''
}
function close(event: Event) {
  if (!button.value?.contains(event.target as Node)) popup.value = false
}
onMounted(() => {
  document.addEventListener('pointerdown', close)
  document.addEventListener('focusin', close)
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', close)
  document.removeEventListener('focusin', close)
})
</script>
<template>
  <div ref="button" class="picker" :class="{ small }" @keydown.esc="popup = false">
    <input
      ref="file"
      data-testid="select-files"
      type="file"
      :accept="fileAccept(tool)"
      :multiple="!tool || isVideoTool(tool) || maxFiles(tool) > 1"
      hidden
      @change="handle"
    />
    <input ref="folder" type="file" webkitdirectory multiple hidden @change="handle" />
    <button
      class="pick-main"
      @click="
        () => {
          popup = false
          file?.click()
        }
      "
    >
      <component :is="small ? Plus : Upload" />{{
        small ? t('添加文件', 'Add files') : t('选择文件', 'Choose files')
      }}
    </button>
    <template v-if="!tool || isVideoTool(tool) || maxFiles(tool) > 1">
      <button
        class="pick-more"
        :aria-expanded="popup"
        :aria-label="t('更多导入方式', 'More import options')"
        @click="popup = !popup"
      >
        <ChevronDown />
      </button>
      <div v-if="popup" class="popup shadow">
        <button
          @click="
            () => {
              popup = false
              file?.click()
            }
          "
        >
          <FilePlus2 />{{ t('选择文件', 'Choose files') }}
        </button>
        <button
          @click="
            () => {
              popup = false
              folder?.click()
            }
          "
        >
          <FolderOpen />{{ t('选择文件夹', 'Choose folder') }}
        </button>
      </div>
    </template>
  </div>
</template>
