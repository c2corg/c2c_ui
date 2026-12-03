<template>
  <!-- a summit or a pass tapped in the panorama or the camera view: what it is, how far, how much higher, in which
       direction; then its page or the map. From the bottom; its own pointers and wheel, not those of the view under it -->
  <section class="peak-sheet" :aria-label="peak.title" @pointerdown.stop @wheel.stop>
    <div class="peak-sheet-head">
      <span class="peak-sheet-icon" aria-hidden="true">
        <icon-waypoint-type :waypoint-type="peak.type" />
      </span>
      <div class="peak-sheet-title">
        <h2>{{ peak.title }}</h2>
        <span>
          {{ typeName }}
          <template v-if="peak.elevation !== null">· {{ peak.elevation }} m</template>
        </span>
      </div>
      <button type="button" class="peak-sheet-close" :aria-label="$gettext('Close')" @click="$emit('close')">
        <fa-icon icon="xmark" />
      </button>
    </div>
    <dl class="peak-sheet-facts">
      <div>
        <dt>{{ $gettext('Distance') }}</dt>
        <dd>{{ facts.distance }}</dd>
      </div>
      <div v-if="facts.above">
        <dt>{{ fromDevice ? $gettext('Above you') : $gettext('Above the point') }}</dt>
        <dd>{{ facts.above }}</dd>
      </div>
      <div>
        <dt>{{ $gettext('Direction') }}</dt>
        <dd>{{ facts.direction }}</dd>
      </div>
    </dl>
    <div class="peak-sheet-buttons">
      <button type="button" class="button" @click="$emit('show', [peak.lon, peak.lat])">
        {{ $gettext('Show on the map') }}
      </button>
      <button type="button" class="button is-primary" @click="$emit('open', peak.id)">
        {{ $gettext('Open its page') }}
      </button>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import type { SeenPeak } from './panorama';
import { compassName } from './panorama-draw';

import { useGlobalProperties } from '@/js/composables/global-properties';
import { formatLength } from '@/js/length-format';

const props = defineProps<{
  peak: SeenPeak;
  /** The altitude of the eye (m), null unknown: how much higher the peak is */
  eye: number | null;
  /** Seen from the device (the camera view: above you), not from a point of the map (the panorama: above the point) */
  fromDevice?: boolean;
}>();
defineEmits<{ close: []; show: [lonLat: [number, number]]; open: [id: number] }>();

const { $gettext, $language } = useGlobalProperties();

// a summit, a pass; else the type of a waypoint of a route (a hut, an access...)
const typeName = computed(() => {
  if (props.peak.type === 'pass') return $gettext('Pass');
  if (props.peak.type === 'summit') return $gettext('Summit');
  const name = $gettext(props.peak.type, 'waypoint_types');
  return name.charAt(0).toUpperCase() + name.slice(1);
});

const RAD = Math.PI / 180;

const facts = computed(() => {
  const { value, unit } = formatLength(props.peak.distance, $language.current);
  const above =
    props.peak.elevation !== null && props.eye !== null ? Math.round(props.peak.elevation - props.eye) : null;
  const degrees = ((Math.round(props.peak.azimuth / RAD) % 360) + 360) % 360;
  return {
    distance: `${value} ${unit}`,
    above: above === null ? '' : `${above > 0 ? '+' : above < 0 ? '−' : ''}${Math.abs(above)} m`,
    direction: `${compassName(degrees)} ${degrees}°`,
  };
});
</script>

<style scoped>
.peak-sheet {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
  max-width: 30rem;
  margin: 0 auto;
  padding: 1rem 1.1rem calc(env(safe-area-inset-bottom) + 1.2rem);
  border-radius: 16px 16px 0 0;
  background: var(--app-surface, white);
  box-shadow: 0 -4px 18px rgba(0, 0, 0, 0.3);
  color: var(--c2c-text);
  /* over views that take the pointers and forbid selecting */
  touch-action: auto;
  user-select: text;
}

.peak-sheet-head {
  display: flex;
  align-items: flex-start;
  gap: 0.75rem;
}

.peak-sheet-icon {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 2.75rem;
  height: 2.75rem;
  border-radius: 50%;
  background: var(--c2c-white-ter);
}

.peak-sheet-title {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.2rem;
  min-width: 0;

  h2 {
    margin: 0;
    font-size: 1.25rem;
    font-weight: 700;
  }
}

.peak-sheet-close {
  width: 2.75rem;
  height: 2.75rem;
  margin: -0.5rem -0.6rem 0 0;
  border: 0;
  background: none;
  color: inherit;
  font-size: 1.1rem;
  cursor: pointer;
}

.peak-sheet-facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(0, 1fr));
  gap: 0.5rem;
  margin: 0;

  div {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    padding: 0.6rem;
    border-radius: 8px;
    background: var(--c2c-white-ter);
  }

  dt {
    font-size: 0.75rem;
  }

  dd {
    margin: 0;
    font-size: 1.05rem;
    font-weight: 700;
  }
}

.peak-sheet-buttons {
  display: flex;
  gap: 0.6rem;

  .button {
    flex: 1;
  }
}
</style>
