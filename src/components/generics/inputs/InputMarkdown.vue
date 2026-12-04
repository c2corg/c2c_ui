<template>
  <div class="control">
    <markdown-editor
      :model-value="value_ as string"
      @update:model-value="value_ = $event"
      :placeholder="placeholder"
      :images="images"
    />
  </div>
</template>

<script setup lang="ts">
import type { PropType } from 'vue';

import { baseInputProps, useInputValue } from './input-value';

import MarkdownEditor from '@/components/markdown-editor/MarkdownEditor.vue';

const props = defineProps({
  ...baseInputProps,
  modelValue: {
    type: String,
    default: null,
  },
  // the images of the edited document, for the image button of the editor
  images: {
    type: Array as PropType<InstanceType<typeof MarkdownEditor>['images']>,
    default: () => [],
  },
});
const emit = defineEmits(['update:modelValue']);

const { value_ } = useInputValue(props, emit);
</script>
