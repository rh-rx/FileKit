<script setup lang="ts">
import { t, busy } from '../../state'
import { useStudio } from './context'
import { outputName } from '../../core/studio/model'
const { d } = useStudio()
const tracks = d.info!.audio
</script>
<template>
  <label class="field" v-if="tracks.length"
    >{{ t('音轨', 'Audio track') }}
    <select v-model.number="d.config.track" :disabled="busy" data-testid="track">
      <option :value="0" v-if="tracks.length > 1" disabled>
        {{ t('请选择要处理的音轨', 'Select one track') }}
      </option>
      <option v-for="a in tracks" :key="a.number" :value="a.number">
        #{{ a.number }} {{ a.language !== 'und' ? a.language.toUpperCase() : '' }} ·
        {{ outputName(a.codec) }} · {{ a.channels }} ch · {{ a.rate / 1000 }} kHz ·
        {{ a.duration.toFixed(2) }} s
      </option>
    </select>
  </label>
  <p v-else class="s-warning" role="alert">
    {{
      t('没有音频轨道，请选择有声音的文件。', 'This file has no audio track. Choose a file with sound.')
    }}
  </p>
</template>
