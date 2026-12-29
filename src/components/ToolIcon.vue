<script setup lang="ts">
import {
  FileDown,
  Images,
  AudioLines,
  FileVideo,
  Captions,
  Speech,
  ScanText,
  Clapperboard,
  VolumeX,
  Film,
  ImageDown,
  RefreshCw,
  Scaling,
  FileImage,
  Files,
  Scissors,
  FolderPen,
  CopyCheck,
  ShieldCheck,
  ContactRound,
  TextAlignStart,
  Columns2,
  Workflow,
} from '@lucide/vue'
import { getTool, type ToolKey } from '../core/catalog'
const icons = {
  FileDown,
  Images,
  AudioLines,
  FileVideo,
  Captions,
  Speech,
  ScanText,
  Clapperboard,
  VolumeX,
  Film,
  ImageDown,
  RefreshCw,
  Scaling,
  FileImage,
  Files,
  Scissors,
  FolderPen,
  CopyCheck,
  ShieldCheck,
  ContactRound,
  TextAlignStart,
  Columns2,
  Workflow,
}
defineProps<{ id: ToolKey }>()
</script>
<template>
  <span class="tool-icon" :class="getTool(id).color" aria-hidden="true">
    <component :is="icons[getTool(id).icon]" />
  </span>
</template>
