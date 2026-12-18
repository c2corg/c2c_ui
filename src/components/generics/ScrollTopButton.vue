<template>
  <!-- shown once the page is scrolled a screen down: back to the top of the page -->
  <transition name="scroll-top-fade">
    <button
      v-if="visible"
      type="button"
      class="scroll-top-button"
      :title="$gettext('Back to the top')"
      :aria-label="$gettext('Back to the top')"
      @click="toTop"
    >
      <fa-icon icon="arrow-up" />
    </button>
  </transition>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';

const visible = ref(false);
let frame = 0;

// further down than a screen: the top is out of sight
function update() {
  frame = 0;
  visible.value = window.scrollY > window.innerHeight;
}

function onScroll() {
  if (!frame) {
    frame = window.requestAnimationFrame(update);
  }
}

function toTop() {
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({ top: 0, behavior: reduced ? 'instant' : 'smooth' });
}

onMounted(() => {
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  update();
});

onBeforeUnmount(() => {
  window.removeEventListener('scroll', onScroll);
  window.removeEventListener('resize', onScroll);
  if (frame) {
    window.cancelAnimationFrame(frame);
  }
});
</script>

<style scoped>
.scroll-top-button {
  position: fixed;
  left: 50%;
  bottom: calc(var(--c2c-bottom-bar-height) + 1rem);
  /* under the bottom bar (28) and the dialogs */
  z-index: 27;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 2.75rem;
  height: 2.75rem;
  padding: 0;
  border: 1px solid var(--app-border);
  border-radius: 50%;
  background: var(--app-surface);
  color: var(--c2c-text);
  font-size: 1.1rem;
  box-shadow: 0 2px 8px hsla(0, 0%, 0%, 0.15);
  cursor: pointer;
  transform: translateX(-50%);
}

.scroll-top-button:hover {
  background: var(--c2c-hover-background);
}

.scroll-top-button:focus-visible {
  outline: 2px solid var(--c2c-link);
  outline-offset: 2px;
}

.scroll-top-fade-enter-active,
.scroll-top-fade-leave-active {
  transition:
    opacity 0.2s,
    transform 0.2s;
}

.scroll-top-fade-enter-from,
.scroll-top-fade-leave-to {
  opacity: 0;
  transform: translate(-50%, 0.5rem);
}

@media (prefers-reduced-motion: reduce) {
  .scroll-top-fade-enter-active,
  .scroll-top-fade-leave-active {
    transition: none;
  }
}
</style>
