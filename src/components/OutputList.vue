<script setup lang="ts">
import { Download, FileCheck2 } from '@lucide/vue'
import { download, formatSize, type ResultFile } from '../core/files'
import { t } from '../state'
defineProps<{ items: ResultFile[] }>()
</script>
<template>
  <div class="scroll-list">
    <div v-for="item in items" :key="item.name" class="file-row row">
      <FileCheck2 class="good" />
      <div class="file-info">
        <b class="cut" :title="item.name">{{ item.name }}</b><span class="file-size">{{
          formatSize(item.blob.size)
        }}</span>
      </div>
      <button
        class="icon-button good"
        :aria-label="t('下载', 'Download') + ' ' + item.name"
        @click="download(item)"
      >
        <Download />
      </button>
    </div>
  </div>
</template>
