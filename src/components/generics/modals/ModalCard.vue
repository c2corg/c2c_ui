<template>
  <div class="modal" :class="{ 'is-active': visible, 'is-wide': wide }">
    <div class="modal-background" @click="hide" />
    <div class="modal-card">
      <header v-if="$slots.title" class="modal-card-head" :class="{ 'has-actions': $slots.actions }">
        <p class="modal-card-title">
          <slot name="title">Modal title</slot>
        </p>
        <!-- links or buttons next to the title, for a modal that needs no footer -->
        <div v-if="$slots.actions" class="modal-card-actions">
          <slot name="actions" />
        </div>
        <button class="delete" aria-label="close" @click="hide" />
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
import { useModal } from '@/js/composables/modal';

defineProps({
  wide: {
    type: Boolean,
    default: false,
  },
});

const emit = defineEmits<{ show: []; hide: [] }>();

const { visible, show, hide } = useModal(emit);

// the parents show and hide it through a template ref
defineExpose({ visible, show, hide });
</script>

<style scoped>
/* the title, the links and the close button wrap on a narrow screen, rather than push the button out of the card */
.has-actions {
  flex-wrap: wrap;
  gap: 0.5rem;
}

.has-actions .modal-card-title {
  flex: 1 1 8rem;
  min-width: 0;
}

.has-actions .delete {
  margin-left: auto;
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
