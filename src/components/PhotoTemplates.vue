<script setup lang="ts">
import { ref } from 'vue'
import { BookmarkPlus, Trash2, Check } from '@lucide/vue'
import { t, notify, templates } from '../state'
import { validStep, type Photo } from '../core/flow'
import { formatName, limitOf } from '../core/inspection'
import Modal from './Modal.vue'
const photo = defineModel<Photo>({ required: true })
const title = ref('')
const show = ref(false)
const remove = ref<number>()
const prepare = () => {
  title.value = ''
  show.value = true
}
function save() {
  const name = title.value.trim()
  if (!name || !validStep({ kind: 'photo', value: photo.value })) return
  if (templates.value.some((d) => d.name === name)) return
  const value = { ...photo.value, x: 50, y: 50, zoom: 100 }
  templates.value.unshift({ name, value })
  show.value = false
  notify(t('规格已保存，只在此浏览器可用', 'Preset saved in this browser'))
}
function load(value: Photo) {
  const { x, y, zoom } = photo.value
  photo.value = { ...value, x, y, zoom }
  notify(t('已应用规格', 'Preset applied'))
}
</script>
<template>
  <div class="templates">
    <div class="row spread wrap">
      <b>{{ t('我的规格', 'My presets') }}</b>
      <button
        class="link"
        :disabled="!validStep({ kind: 'photo', value: photo }) || templates.length >= 30"
        @click="prepare"
      >
        <BookmarkPlus />{{ t('保存为模板', 'Save preset') }}
      </button>
    </div>
    <p class="hint" v-if="!templates.length">
      {{
        t(
          '保存格式、像素、大小上限和隐私选项。',
          'Save format, dimensions, size and privacy preferences.',
        )
      }}
    </p>
    <div v-else class="template-list">
      <div v-for="(entry, i) in templates" :key="entry.name" class="row spread">
        <button class="apply-template" @click="load(entry.value)">
          <b class="cut">{{ entry.name }}</b>
          <small
            >{{ formatName(entry.value.format ?? 'jpeg') }} · {{ entry.value.width }} ×
            {{ entry.value.height }} · {{ limitOf(entry.value).toLocaleString('en-US') }} B</small
          >
        </button>
        <button
          class="icon-button remove"
          :aria-label="t('删除模板', 'Remove preset') + ' ' + entry.name"
          @click="remove = i"
        >
          <Trash2 />
        </button>
      </div>
    </div>
    <Modal v-if="show" :title="t('保存报名照规格', 'Save photo preset')" @close="show = false">
      <form class="stack" @submit.prevent="save">
        <label class="field"
          >{{ t('模板名称', 'Preset name')
          }}<input
            v-model="title"
            type="text"
            required
            maxlength="32"
            autofocus
            :placeholder="t('例如，考试报名', 'e.g. Exam photo')"
        /></label>
        <p class="hint">
          {{
            t(
              '只保存填写的规格和选项，不保存照片或取景位置。',
              'Only settings are stored. Photos and crop positions remain private.',
            )
          }}
        </p>
        <p v-if="templates.some((d) => d.name === title.trim())" class="error">
          {{ t('名称已存在，请换一个名称', 'Use a different name for this preset.') }}
        </p>
        <div class="modal-actions">
          <button type="button" class="secondary" @click="show = false">
            {{ t('取消', 'Cancel') }}
          </button>
          <button
            class="primary"
            :disabled="!title.trim() || templates.some((d) => d.name === title.trim())"
          >
            <Check />{{ t('保存模板', 'Save preset') }}
          </button>
        </div>
      </form>
    </Modal>
    <Modal
      v-if="remove !== undefined"
      :title="t('删除规格', 'Delete preset')"
      @close="remove = undefined"
    >
      <p class="muted">{{ t('确认删除模板', 'Delete preset') }} “{{ templates[remove].name }}”?</p>
      <div class="modal-actions">
        <button class="secondary" @click="remove = undefined">{{ t('取消', 'Cancel') }}</button>
        <button
          class="danger"
          @click="
            () => {
              if (remove !== undefined) templates.splice(remove, 1)
              remove = undefined
            }
          "
        >
          {{ t('确认删除', 'Delete') }}
        </button>
      </div>
    </Modal>
  </div>
</template>
