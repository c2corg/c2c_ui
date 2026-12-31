<template>
  <component
    :is="list.airspaces ? AirspaceInformation : DocumentSheet"
    class="map-document-sheet ol-track-panel"
    v-bind="list.airspaces ? { airspaces: list.airspaces } : { title: $gettext('Tracks here') }"
    @close="$emit('close')"
  >
    <template #icon><fa-icon icon="route" /></template>
    <!-- the airspaces may fill the sheet: the way to the tracks under them -->
    <template v-if="list.airspaces" #before>
      <button type="button" class="track-panel-link" @click="scrollToTracks">
        {{ $gettext('Tracks here') }} ({{ list.entries.length }}) <fa-icon icon="chevron-down" />
      </button>
    </template>
    <h3 v-if="list.airspaces" ref="heading" class="track-panel-heading">
      {{ $gettext('Tracks here') }}
    </h3>
    <p v-if="list.truncated" class="track-panel-truncated">
      {{ $gettext('Only the most recent ones are listed') }}
      <template v-if="list.count">({{ list.count.count }}{{ list.count.capped ? '+' : '' }})</template>
    </p>
    <ul>
      <li
        v-for="entry of list.entries"
        :key="`${entry.document.type}-${overlayTrackId(entry.document)}`"
        @mouseenter="$emit('highlight', entry)"
        @mouseleave="$emit('highlight', null)"
      >
        <span class="track-swatch" :style="swatchStyle(entry.document)" />
        <div class="track-description">
          <!-- an outing of a partner: its page on their site -->
          <a
            v-if="isPartnerTrack(entry.document) && httpUrl(entry.document.url)"
            :href="httpUrl(entry.document.url)"
            target="_blank"
            rel="noopener"
            @click="$emit('close')"
            >{{ entry.document.title }}</a
          >
          <span v-else-if="isPartnerTrack(entry.document)">{{ entry.document.title }}</span>
          <router-link
            v-else
            :to="{
              name: $documentUtils.getDocumentType(entry.document.type),
              params: { id: entry.document.document_id },
            }"
            :target="openInNewTab ? '_blank' : undefined"
            @click.capture="$emit('row-click', $event, entry)"
            @click="!$event.defaultPrevented && $emit('close')"
            >{{ entry.document.title }}</router-link
          >
          <div class="track-meta">
            <span v-if="entry.document.date_end">
              {{ $dateUtils.toLocalizedString(entry.document.date_end, 'll') }}
            </span>
            <document-rating :document="entry.document" />
            <activities :activities="entry.document.activities" class="is-size-5" />
            <span v-if="isPartnerTrack(entry.document)">{{ partnerCredit(entry.document) }}</span>
          </div>
        </div>
        <!-- what the page offers for a route or an outing of c2c, without opening its sheet -->
        <slot v-if="!isPartnerTrack(entry.document)" name="track-actions" :entry="entry" :document="entry.document" />
      </li>
    </ul>
  </component>
</template>

<script setup lang="ts">
import { useTemplateRef } from 'vue';

import AirspaceInformation from './AirspaceInformation.vue';
import DocumentSheet from './DocumentSheet.vue';
import {
  DENSITY_OVERLAYS,
  isPartnerTrack,
  overlayTrackId,
  type OverlayTrack,
  partnerCredit,
  type TrackEntry,
} from './density-overlays';
import type { TrackList } from './map-sheet';

import { httpUrl, sourceColor } from '@/js/partner-sources';
import { prefersReducedMotion } from '@/js/reduced-motion';

defineProps<{ list: TrackList; openInNewTab?: boolean }>();
defineEmits<{
  close: [];
  highlight: [entry: TrackEntry | null];
  'row-click': [event: MouseEvent, entry: TrackEntry];
}>();

const heading = useTemplateRef<HTMLElement>('heading');
const scrollToTracks = () => heading.value?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' });

function swatchStyle(document: OverlayTrack) {
  const { trackColor, casingColor } = DENSITY_OVERLAYS[document.type === 'o' ? 'outing' : 'route'];
  return isPartnerTrack(document)
    ? { background: sourceColor(document.source), borderColor: '#ffffff' }
    : { background: trackColor, borderColor: casingColor };
}
</script>

<style scoped>
.ol-track-panel {
  .track-panel-link {
    align-self: flex-start;
    padding: 0;
    border: 0;
    background: none;
    color: var(--c2c-primary-text);
    font: inherit;
    font-size: 0.9rem;
    cursor: pointer;

    &:hover {
      text-decoration: underline;
    }
  }

  .track-panel-heading {
    margin: 0;
    padding-top: 0.75rem;
    border-top: 1px solid var(--c2c-grey-lighter);
    font-size: 1.1rem;
    font-weight: 700;
  }

  /* below a low map, the page scrolls: not under the navigation */
  &.is-below .track-panel-heading {
    scroll-margin-top: var(--c2c-navbar-height);
  }

  .track-panel-truncated {
    margin: 0;
    color: var(--c2c-grey-darker);
    font-size: 0.9rem;
  }

  ul {
    margin: 0 -1rem;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    gap: 0.6em;
    padding: 6px 1rem;

    &:hover {
      background: var(--c2c-hover-background);
    }

    & + li {
      border-top: 1px solid var(--c2c-grey-lightest);
    }
  }

  .track-swatch {
    flex: none;
    width: 1.4em;
    height: 0.7em;
    border: 2px solid;
    border-radius: 4px;
  }

  .track-description {
    flex: 1;
    min-width: 0;
  }

  .track-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 0.7em;
    color: var(--app-text-muted);
    font-size: 0.85em;
  }
}

@media (pointer: coarse) {
  .ol-track-panel li {
    min-height: 44px;
  }
}
</style>
