<script setup lang="ts">
import { t } from '../state'
import type { Step } from '../core/flow'
import SizeLimit from './SizeLimit.vue'
import PhotoTemplates from './PhotoTemplates.vue'
import { formatName } from '../core/inspection'
defineProps<{ standalone?: boolean }>()
const formats = ['jpeg', 'png', 'webp'] as const
const step = defineModel<Step>({ required: true })
const sizes = [
  [295, 413, '一寸', '1 inch'],
  [413, 579, '二寸', '2 inch'],
  [260, 378, '小一寸', 'Small 1 inch'],
  [390, 567, '小二寸', 'Small 2 inch'],
  [354, 472, '报名照', 'Registration'],
] as const
function preset(e: Event) {
  const size = sizes[Number((e.target as HTMLSelectElement).value)]
  if (size && step.value.kind === 'photo') {
    step.value.value.width = size[0]
    step.value.value.height = size[1]
  }
}
</script>
<template>
  <div class="step-fields stack">
    <template v-if="step.kind === 'compress'">
      <div class="segment">
        <button :aria-pressed="step.value.mode === 'size'" @click="step.value.mode = 'size'">
          {{ t('指定大小', 'Size limit') }}
        </button>
        <button :aria-pressed="step.value.mode === 'quality'" @click="step.value.mode = 'quality'">
          {{ t('按质量压缩', 'By quality') }}
        </button>
      </div>
      <template v-if="step.value.mode === 'size'">
        <SizeLimit :value="step.value" presets />
        <label class="check"
          ><input v-model="step.value.shrink" type="checkbox" />{{
            t('必要时允许缩小尺寸', 'Allow resizing if needed')
          }}</label
        >
      </template>
    </template>
    <template v-if="step.kind === 'convert' || step.kind === 'compress'">
      <label class="field"
        >{{ t('输出格式', 'Output format') }}
        <select v-model="step.value.format">
          <option value="jpeg">JPG</option>
          <option v-if="step.kind === 'convert'" value="png">PNG</option>
          <option value="webp">WebP</option>
        </select>
      </label>
      <label
        v-if="(step.kind === 'convert' || step.value.mode === 'quality') && step.value.format !== 'png'"
        class="field"
      >
        <span class="row spread"
          >{{ t('图片质量', 'Quality') }}<b>{{ step.value.quality }}%</b></span
        >
        <input v-model.number="step.value.quality" min="1" max="100" type="range" />
      </label>
      <p v-if="step.kind === 'compress' && step.value.mode === 'size'" class="hint">
        {{
          t(
            '格式相同且已达标的图片将保留原始内容，包括元数据。',
            'Images already within this limit and format are kept as is, including metadata.',
          )
        }}
      </p>
      <p v-if="step.value.format === 'jpeg'" class="hint">
        {{ t('JPG 将透明区域填充为白色。', 'Transparent areas become white in JPG.') }}
      </p>
    </template>
    <template v-if="step.kind === 'resize'">
      <label class="field"
        >{{ t('缩放方式', 'Resize by') }}
        <select v-model="step.value.mode">
          <option value="width">{{ t('固定宽度，等比缩放', 'Width, keep aspect ratio') }}</option>
          <option value="height">{{ t('固定高度，等比缩放', 'Height, keep aspect ratio') }}</option>
          <option value="percent">{{ t('按百分比缩放', 'Percentage') }}</option>
          <option value="exact">{{ t('指定宽高，拉伸填满', 'Exact dimensions, stretch') }}</option>
        </select>
      </label>
      <div class="columns">
        <label v-if="step.value.mode === 'percent'" class="field"
          >{{ t('缩放比例 (%)', 'Scale (%)')
          }}<input v-model.number="step.value.percent" min="1" max="500" type="number"
        /></label>
        <label v-if="step.value.mode === 'exact' || step.value.mode === 'width'" class="field"
          >{{ t('宽度 (px)', 'Width (px)')
          }}<input v-model.number="step.value.width" min="1" max="16384" type="number"
        /></label>
        <label v-if="step.value.mode === 'exact' || step.value.mode === 'height'" class="field"
          >{{ t('高度 (px)', 'Height (px)')
          }}<input v-model.number="step.value.height" min="1" max="16384" type="number"
        /></label>
      </div>
    </template>
    <template v-if="step.kind === 'rename'">
      <label class="field"
        >{{ t('命名规则', 'Naming rule') }}
        <select v-model="step.value.mode">
          <option value="series">{{ t('统一名称 + 序号', 'Numbered sequence') }}</option>
          <option value="affix">{{ t('原文件名添加前后缀', 'Add prefix or suffix') }}</option>
          <option value="replace">{{ t('查找并替换', 'Find and replace') }}</option>
        </select>
      </label>
      <template v-if="step.value.mode === 'replace'">
        <label class="field"
          >{{ t('查找内容', 'Find')
          }}<input
            v-model="step.value.find"
            type="text"
            maxlength="100"
            :placeholder="t('输入要替换的文字', 'Text to replace')"
        /></label>
        <label class="field"
          >{{ t('替换为', 'Replace with')
          }}<input
            v-model="step.value.replacement"
            type="text"
            maxlength="100"
            :placeholder="t('留空即删除', 'Leave blank to remove')"
        /></label>
      </template>
      <template v-else>
        <label class="field"
          >{{ t('前缀', 'Prefix') }}<input v-model="step.value.prefix" type="text" maxlength="100"
        /></label>
        <div v-if="step.value.mode === 'series'" class="columns">
          <label class="field"
            >{{ t('起始序号', 'Start at')
            }}<input v-model.number="step.value.start" type="number" min="0" max="99999999"
          /></label>
          <label class="field"
            >{{ t('序号位数', 'Digits')
            }}<input v-model.number="step.value.pad" type="number" min="1" max="8"
          /></label>
        </div>
        <label class="field"
          >{{ t('后缀', 'Suffix') }}<input v-model="step.value.suffix" type="text" maxlength="100"
        /></label>
      </template>
      <p class="hint">
        {{
          t(
            '保留扩展名，重名时自动添加编号。',
            'Extensions are preserved. Conflicting names are numbered.',
          )
        }}
      </p>
    </template>
    <template v-if="step.kind === 'photo'">
      <label class="field"
        >{{ t('参考规格，可修改', 'Editable size example') }}
        <select
          :value="
            sizes.findIndex(
              (size) =>
                step.kind === 'photo' && size[0] === step.value.width && size[1] === step.value.height,
            )
          "
          @change="preset"
        >
          <option value="-1" disabled>{{ t('自定义尺寸', 'Custom size') }}</option>
          <option v-for="(size, i) in sizes" :key="i" :value="i">
            {{ t(size[2], size[3]) }} · {{ size[0] }} × {{ size[1] }} px
          </option>
        </select>
      </label>
      <div class="columns">
        <label class="field"
          >{{ t('宽度 (px)', 'Width (px)')
          }}<input v-model.number="step.value.width" min="1" max="16384" type="number"
        /></label>
        <label class="field"
          >{{ t('高度 (px)', 'Height (px)')
          }}<input v-model.number="step.value.height" min="1" max="16384" type="number"
        /></label>
      </div>
      <div class="field">
        {{ t('输出格式', 'Output format') }}
        <div class="segment">
          <button
            v-for="fmt in formats"
            :key="fmt"
            :aria-pressed="(step.value.format ?? 'jpeg') === fmt"
            @click="step.value.format = fmt"
          >
            {{ formatName(fmt) }}
          </button>
        </div>
      </div>
      <SizeLimit :value="step.value" />
      <p v-if="step.value.format === 'png'" class="hint">
        {{
          t(
            'PNG 使用无损编码。固定像素时可能超出上限。',
            'Lossless PNG may exceed the limit at fixed dimensions.',
          )
        }}
      </p>
      <label class="check"
        ><input
          :checked="!!step.value.keep && !step.value.strip"
          type="checkbox"
          :disabled="step.value.strip"
          @change="step.value.keep = ($event.target as HTMLInputElement).checked"
        />{{ t('达标时保留原始内容', 'Keep compliant originals') }}</label
      >
      <label class="check"
        ><input v-model="step.value.strip" type="checkbox" />{{
          t('清除位置与拍摄信息', 'Remove location and camera data')
        }}</label
      >
      <p v-if="step.value.strip" class="hint">
        {{
          t(
            '将重新编码每张照片，并复查常见元数据。',
            'Every photo will be re-encoded and checked for common metadata.',
          )
        }}
      </p>
      <p v-else-if="step.value.keep" class="hint">
        {{ t('保留原始内容时会一并保留元数据。', 'Unchanged photos retain their metadata.') }}
      </p>
      <PhotoTemplates v-if="standalone" v-model="step.value" />
      <template v-else>
        <label class="field"
          ><span class="row spread"
            >{{ t('放大裁剪', 'Zoom') }}<b>{{ step.value.zoom }}%</b></span
          ><input v-model.number="step.value.zoom" type="range" min="100" max="400"
        /></label>
        <label class="field"
          >{{ t('水平位置', 'Horizontal position')
          }}<input v-model.number="step.value.x" type="range" min="0" max="100"
        /></label>
        <label class="field"
          >{{ t('垂直位置', 'Vertical position')
          }}<input v-model.number="step.value.y" type="range" min="0" max="100"
        /></label>
      </template>
    </template>
    <p v-if="step.kind === 'strip'" class="hint">
      {{
        t(
          '重新编码图像，移除原有 EXIF、GPS 和拍摄设备等元数据。图片中的可见文字和人脸仍会保留。',
          'Re-encoding removes EXIF, GPS and camera metadata. Visible text and faces remain.',
        )
      }}
    </p>
  </div>
</template>
