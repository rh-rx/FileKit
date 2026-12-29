<script setup lang="ts">
import { ChevronLeft, Star } from '@lucide/vue'
import { t, tr, favorites, star } from '../state'
import { getTool, type ToolKey } from '../core/catalog'
import ToolIcon from './ToolIcon.vue'
defineProps<{ tool: ToolKey }>()
defineEmits<{ back: [] }>()
</script>
<template>
  <div class="tool-header">
    <button class="back" @click="$emit('back')"><ChevronLeft />{{ t('返回', 'Back') }}</button>
    <div class="row">
      <ToolIcon :id="tool" />
      <div>
        <h1>{{ tr(getTool(tool).title) }}</h1>
        <p class="muted">{{ tr(getTool(tool).desc) }}</p>
      </div>
      <button
        v-if="tool !== 'flow'"
        class="icon-button star"
        :class="{ selected: favorites.includes(tool) }"
        :aria-pressed="favorites.includes(tool)"
        :aria-label="t('收藏工具', 'Favorite tool')"
        @click="star(tool)"
      >
        <Star />
      </button>
    </div>
  </div>
</template>
