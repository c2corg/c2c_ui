<template>
  <!-- the button of the position (use-follow-position.ts), in the stack of the top left corner -->
  <div class="c2c-map-locate">
    <div :title="$gettext('Recenter on your current position')" class="ol-control ol-control-center-on-geolocation">
      <button
        :aria-label="$gettext('Recenter on your current position')"
        :aria-pressed="following !== 'off'"
        :class="['c2c-map-position-' + following, { 'c2c-map-position-blocked': blocked }]"
        @click="$emit('click')"
      >
        <fa-icon icon="bullseye" />
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
// The button that centres the map on the position of the device, or follows it, as useFollowPosition says; the marker
// of the position is styled here too
import type { PropType } from 'vue';

import type { FollowState } from './use-follow-position';

defineProps({
  following: { type: String as PropType<FollowState>, required: true },
  blocked: { type: Boolean, default: false },
});
defineEmits<{ click: [] }>();
</script>

<style scoped>
/* following the position: a white border, dashed once the map was moved by hand; no focus outline after a tap, which
   would thicken it (the keyboard keeps it) */
.ol-control-center-on-geolocation button:is(.c2c-map-position-centred, .c2c-map-position-waiting) {
  border: 2px solid white;
}

.ol-control-center-on-geolocation button.c2c-map-position-moved {
  border: 2px dashed white;
}

.ol-control-center-on-geolocation button:focus:not(:focus-visible) {
  outline: none;
}

.c2c-map-locate {
  position: relative;
  pointer-events: auto;

  > .ol-control {
    position: relative;
  }
}

/* the location refused: the icon crossed out */
.ol-control-center-on-geolocation button.c2c-map-position-blocked {
  position: relative;

  &::after {
    content: '';
    position: absolute;
    top: 50%;
    left: 15%;
    width: 70%;
    height: 2px;
    background: white;
    box-shadow: 0 0 0 1px rgba(0, 60, 136, 0.9);
    transform: rotate(-45deg);
  }
}

.ol-control-center-on-geolocation button.c2c-map-position-waiting svg {
  animation: c2c-map-position-blink 1s ease-in-out infinite alternate;
}

@keyframes c2c-map-position-blink {
  to {
    opacity: 0.3;
  }
}

/* the marker of the position is outside the template: not scoped */
:global(.c2c-map-position) {
  display: grid;
  place-items: center;
  pointer-events: none;
}

:global(.c2c-map-position > *) {
  grid-area: 1 / 1;
  border-radius: 50%;
}

:global(.c2c-map-position-accuracy) {
  background: rgba(0, 60, 136, 0.15);
  border: 1px solid rgba(0, 60, 136, 0.4);
}

:global(.c2c-map-position-heading) {
  display: none;
  overflow: visible;
  fill: rgba(0, 60, 136, 0.6);
  stroke: white;
  stroke-width: 1px;
  stroke-linejoin: round;
  filter: drop-shadow(0 0 1px rgba(0, 0, 0, 0.5));
}

:global(.c2c-map-position.with-heading .c2c-map-position-heading) {
  display: block;
}

:global(.c2c-map-position-dot) {
  width: 16px;
  height: 16px;
  /* the blue of the map buttons */
  background: rgba(0, 60, 136, 0.6);
  border: 1.5px solid white;
  box-shadow: 0 0 3px rgba(0, 0, 0, 0.5);
}
</style>
