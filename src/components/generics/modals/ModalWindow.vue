<template>
  <div class="modal" :class="{ 'is-active': visible, 'is-wide': wide, 'is-small': small }">
    <div class="modal-background" @click="hide" :class="{ 'is-transparent': hasTransparentShader }" />
    <div
      ref="dialog"
      class="modal-content"
      :class="{ 'has-background-danger has-text-white-bis': isDanger }"
      :role="isDanger ? 'alertdialog' : 'dialog'"
      aria-modal="true"
      tabindex="-1"
      :aria-labelledby="$slots.header ? titleId : undefined"
      :aria-label="$slots.header ? undefined : label"
    >
      <header v-if="$slots.header" class="title is-3">
        <close-button class="modal-close-button is-pulled-right" @click="hide" />
        <div :id="titleId"><slot name="header" /></div>
      </header>
      <close-button v-else class="modal-close-button is-pulled-right" @click="hide" />
      <slot> Modal content </slot>
      <footer v-if="$slots.footer" class="is-3">
        <slot name="footer"></slot>
      </footer>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useTemplateRef } from 'vue';

import CloseButton from '@/components/generics/buttons/CloseButton.vue';
import { useModal } from '@/js/composables/modal';
import { useUid } from '@/js/uid';

defineProps({
  // its name for a screen reader, without a header
  label: {
    type: String,
    default: undefined,
  },
  wide: {
    type: Boolean,
    default: false,
  },
  small: {
    type: Boolean,
    default: false,
  },
  isDanger: {
    type: Boolean,
    default: false,
  },
  hasTransparentShader: {
    type: Boolean,
    default: false,
  },
});

const { uid } = useUid();
const titleId = `modal-title-${uid}`;

const emit = defineEmits<{ show: []; hide: [] }>();

const dialog = useTemplateRef<HTMLElement>('dialog');
const { visible, show, hide } = useModal(emit, dialog);

// the parents show and hide it through a template ref
defineExpose({ visible, show, hide });
</script>

<style scoped>
/* it takes the focus when it opens, with no ring around the whole dialog */
.modal-content:focus {
  outline: none;
}

/* the surface of the theme (App.vue): white, or dark in the dark theme, where the text turns light */
.modal-content {
  background: var(--app-surface);
  border-radius: var(--c2c-floating-radius);
  box-shadow: var(--c2c-floating-shadow);
  padding: 1.5rem;
}

/* in the corner, in the room of the padding */
.modal-close-button {
  margin: -0.75rem -0.75rem 0 0.5rem;
}

.is-transparent {
  background-color: #00000000;
}

.is-wide .modal-content {
  width: 95%;
  /* at least the room its close button takes back */
  padding: max(2%, 0.75rem);
}

.is-small .modal-content {
  width: 30rem;
  max-width: 95%;
}

.title {
  border-bottom: 1px solid var(--app-border);
  padding-bottom: 1.5rem;
}
</style>
