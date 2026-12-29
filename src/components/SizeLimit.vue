<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { t } from '../state'
const props = defineProps<{ value: { kb: number; bytes?: number }; presets?: boolean }>()
const exact = ref(props.value.bytes !== undefined)
watch(
  () => props.value,
  (v) => {
    exact.value = v.bytes !== undefined
  },
)
const limit = computed(() => props.value.bytes ?? props.value.kb * 1024)
function set(v: number, bytes: boolean) {
  const value = props.value
  if (bytes) {
    value.bytes = v
    value.kb = Math.max(1, Math.min(102400, Math.ceil(v / 1024) || 1))
  } else {
    value.kb = v
    delete value.bytes
  }
}
function switchUnit(bytes: boolean) {
  exact.value = bytes
  if (bytes) set(limit.value, true)
  else if (limit.value % 1024 === 0) set(limit.value / 1024, false)
}
function update(e: Event) {
  const n = (e.target as HTMLInputElement).valueAsNumber
  if (!exact.value && !Number.isInteger(n)) set(n * 1024, true)
  else set(n, exact.value)
}
</script>
<template>
  <div class="limit-field">
    <div class="limit-entry">
      <label class="field">
        {{ t('目标大小上限', 'Size limit') }} ({{ exact ? 'B' : 'KB' }})
        <input
          type="number"
          :min="exact ? 1 : 1 / 1024"
          :max="exact ? 104857600 : 102400"
          :step="exact ? 1 : 'any'"
          :value="limit ? (exact ? limit : limit / 1024) : ''"
          @input="update"
        />
      </label>
      <div class="segment units">
        <button :aria-pressed="!exact" @click="switchUnit(false)">KB</button>
        <button :aria-pressed="exact" @click="switchUnit(true)">{{ t('字节', 'Bytes') }}</button>
      </div>
    </div>
    <p class="hint">
      1 KB = 1,024 {{ t('字节', 'bytes') }}
      <template v-if="limit > 0 && !exact"> · ≤ {{ limit.toLocaleString('en-US') }} B</template>
    </p>
    <div class="chips" v-if="presets">
      <button
        v-for="n in [100, 200, 500, 1024]"
        :key="n"
        :aria-pressed="limit === n * 1024"
        @click="set(exact ? n * 1024 : n, exact)"
      >
        {{ n === 1024 ? '1 MB' : n + ' KB' }}
      </button>
    </div>
  </div>
</template>
