<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { X } from '@lucide/vue'
import { t } from '../state'
defineProps<{ title: string }>()
defineEmits<{ close: [] }>()
const box = ref<HTMLDialogElement>()
onMounted(() => box.value?.showModal())
onBeforeUnmount(() => box.value?.close())
</script>
<template>
  <dialog ref="box" :aria-label="title" @cancel.prevent="$emit('close')" @click.self="$emit('close')">
    <div class="modal-inner">
      <header class="row spread">
        <h2>{{ title }}</h2>
        <button class="icon-button" :aria-label="t('关闭', 'Close')" @click="$emit('close')">
          <X />
        </button>
      </header>
      <slot />
    </div>
  </dialog>
</template>
