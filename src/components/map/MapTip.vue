<template>
  <!-- a tip on a button of the map the first time it shows (the panorama, the camera view): on the right of the
       button, opening downwards from its top, or upwards from its bottom for a button low in the map -->
  <div class="map-tip" :class="`map-tip--${opens ?? 'down'}`" role="dialog" :aria-label="title" @click.stop>
    <p class="map-tip-title">{{ title }}</p>
    <p>{{ text }}</p>
    <div class="map-tip-buttons">
      <button type="button" class="button is-small is-white" @click.stop="$emit('dismiss')">
        {{ $gettext('Got it') }}
      </button>
      <button type="button" class="button is-small is-primary" @click.stop="$emit('try')">
        {{ $gettext('Try it') }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
defineProps<{
  title: string;
  text: string;
  /** Downwards from the top of the button (the default), or upwards from its bottom */
  opens?: 'down' | 'up';
}>();
defineEmits<{ dismiss: []; try: [] }>();
</script>

<style scoped>
.map-tip {
  position: absolute;
  z-index: 2;
  left: calc(100% + 0.8em);
  width: 15rem;
  max-width: calc(100vw - 6rem);
  padding: 0.75rem 0.9rem;
  border-radius: 8px;
  background: var(--app-surface, white);
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.25);
  color: var(--c2c-text);
  font-size: 0.85rem;
  line-height: 1.4;
  pointer-events: auto;

  /* towards the button */
  &::before {
    content: '';
    position: absolute;
    left: -6px;
    width: 12px;
    height: 12px;
    background: inherit;
    transform: rotate(45deg);
  }

  p {
    margin: 0 0 0.5rem;
  }
}

.map-tip--down {
  top: -0.4em;

  &::before {
    top: 1.1em;
  }
}

.map-tip--up {
  bottom: -0.4em;

  &::before {
    bottom: 1.1em;
  }
}

.map-tip-title {
  font-weight: 700;
}

.map-tip-buttons {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
}
</style>
