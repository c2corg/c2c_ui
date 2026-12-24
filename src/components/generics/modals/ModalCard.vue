<template>
  <div class="modal" :class="{ 'is-active': visible, 'is-wide': wide }">
    <div class="modal-background" @click="hide" />
    <div
      ref="dialog"
      class="modal-card"
      role="dialog"
      aria-modal="true"
      tabindex="-1"
      :aria-labelledby="$slots.title ? titleId : undefined"
      :aria-label="$slots.title ? undefined : label"
    >
      <header v-if="$slots.title" class="modal-card-head" :class="{ 'has-actions': $slots.actions }">
        <p :id="titleId" class="modal-card-title">
          <slot name="title">Modal title</slot>
        </p>
        <!-- links or buttons next to the title, for a modal that needs no footer -->
        <div v-if="$slots.actions" class="modal-card-actions">
          <slot name="actions" />
        </div>
        <close-button class="modal-close-button" @click="hide" />
      </header>
      <section class="modal-card-body">
        <slot> Modal content </slot>
      </section>
      <footer v-if="$slots.footer" class="modal-card-foot">
        <slot name="footer">footer</slot>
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
  // names the dialog without a title for the screen readers
  label: {
    type: String,
    default: undefined,
  },
  wide: {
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
.modal-card:focus {
  outline: none;
}

/* the title, the links and the close button wrap on a narrow screen, rather than push the button out of the card */
.has-actions {
  flex-wrap: wrap;
  gap: 0.5rem;
}

.has-actions .modal-card-title {
  flex: 1 1 8rem;
  min-width: 0;
}

/* the header keeps the height of its title */
.modal-close-button {
  margin: -0.6rem -0.6rem -0.6rem auto;
}

.modal-card-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin: 0;
}

.is-wide .modal-card {
  width: 95%;
  padding: 2%;
}
</style>
