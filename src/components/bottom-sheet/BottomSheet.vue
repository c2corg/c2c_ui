<template>
  <!-- a panel from the bottom of the screen, for a phone: over the page, which waits. Sized and closed by its top, as the
       sheets of the map (DocumentSheet.vue). In the body: no parent can clip it nor go over it -->
  <teleport to="body">
    <div v-if="open" class="bottom-sheet-layer no-print">
      <div class="bottom-sheet-backdrop" @click="emit('close')" />
      <section
        ref="sheetEl"
        class="bottom-sheet"
        :class="{ 'is-dragging': dragging }"
        :style="style"
        role="dialog"
        aria-modal="true"
        tabindex="-1"
        :aria-labelledby="titleId"
      >
        <header
          ref="topEl"
          class="bottom-sheet-top"
          @pointerdown="onPointerdown"
          @pointermove="onPointermove"
          @pointerup="onPointerup"
          @pointercancel="onPointerup"
          @click.capture="onClickCapture"
        >
          <button
            ref="handleEl"
            type="button"
            class="sheet-handle"
            :aria-label="$gettext('Resize the panel')"
            @click="toggle"
          />
          <h2 :id="titleId" class="bottom-sheet-title">{{ title }}</h2>
          <close-button class="bottom-sheet-close" @click="emit('close')" />
        </header>
        <div ref="bodyEl" class="bottom-sheet-body"><slot /></div>
        <footer v-if="$slots.footer" class="bottom-sheet-footer"><slot name="footer" /></footer>
      </section>
    </div>
  </teleport>
</template>

<script setup lang="ts">
import { onBeforeUnmount, useTemplateRef, watch } from 'vue';

import CloseButton from '@/components/generics/buttons/CloseButton.vue';
import { useSheetDrag } from '@/components/map/sheet-drag';
import { useBackKeepsPage } from '@/js/composables/back-keeps-page';
import { useDialogFocus } from '@/js/composables/dialog-focus';
import { useEscapeLayer } from '@/js/composables/escape-layer';
import { useUid } from '@/js/uid';

const props = defineProps<{ open: boolean; title: string }>();
const emit = defineEmits<{ close: [] }>();

const titleId = `bottom-sheet-title-${useUid().uid}`;
const sheetEl = useTemplateRef<HTMLElement>('sheetEl');

const { size, dragging, style, onPointerdown, onPointermove, onPointerup, onClickCapture, toggle, reset } =
  useSheetDrag(
    sheetEl,
    useTemplateRef<HTMLElement>('topEl'),
    useTemplateRef<HTMLElement>('bodyEl'),
    useTemplateRef<HTMLElement>('handleEl'),
    () => emit('close')
  );
// over a page that waits, a title alone is of no use
watch(size, (value) => value === 'title' && emit('close'));

const isOpen = () => props.open;
const close = () => emit('close');
useEscapeLayer(isOpen, close);
useDialogFocus(isOpen, sheetEl);
useBackKeepsPage(isOpen, close);

// the page under it does not scroll
const lockScroll = (locked: boolean) => (document.body.style.overflow = locked ? 'hidden' : '');
watch(isOpen, (open) => {
  lockScroll(open);
  reset();
});
onBeforeUnmount(() => props.open && lockScroll(false));
</script>

<style scoped>
.bottom-sheet-layer {
  position: fixed;
  inset: 0;
  /* over the bars of the phone layout (28) */
  z-index: 33;
}

.bottom-sheet-backdrop {
  position: absolute;
  inset: 0;
  background: rgba(10, 10, 10, 0.5);
}

.bottom-sheet {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  display: flex;
  flex-direction: column;
  max-height: var(--sheet-height, 80dvh);
  overflow: hidden;
  border-radius: var(--c2c-floating-radius) var(--c2c-floating-radius) 0 0;
  background: var(--app-surface);
  box-shadow: var(--c2c-floating-shadow);
  color: var(--c2c-text);
  transition: max-height 0.2s ease-out;

  /* it takes the focus when it opens, with no ring around it */
  &:focus {
    outline: none;
  }

  /* follows the finger as it is */
  &.is-dragging {
    transition: none;
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
}

.bottom-sheet-top {
  position: relative;
  display: flex;
  flex: none;
  align-items: center;
  padding: 1rem 0.5rem 0.25rem 1rem;
  /* a finger sizes the sheet with it */
  touch-action: none;
}

.bottom-sheet-title {
  flex: 1;
  margin: 0;
  font-size: 1.1rem;
  font-weight: 700;
}

.bottom-sheet-body {
  flex: 0 1 auto;
  min-height: 0;
  padding: 0.5rem 1rem 1rem;
  overflow: hidden auto;
  overscroll-behavior: contain;

  /* iOS zooms in on smaller inputs */
  :deep(input) {
    font-size: 16px;
  }
}

.bottom-sheet-footer {
  display: flex;
  flex: none;
  gap: 0.6rem;
  padding: 0.6rem 1rem calc(env(safe-area-inset-bottom) + 0.6rem);
  border-top: 1px solid var(--app-border);

  :deep(.button) {
    flex: 1;
  }
}
</style>
