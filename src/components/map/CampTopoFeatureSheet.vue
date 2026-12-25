<template>
  <!-- a peak, a hut, a spring, a path... of the CampTopo map clicked or tapped (map-camptopo-features.ts), in the sheet
       of the documents (DocumentSheet.vue): its name in the language of the UI, what it is, a few facts of OpenStreetMap,
       and the way to it there -->
  <document-sheet
    class="map-document-sheet camptopo-feature-sheet"
    :title="name || kindName"
    :tiles="tiles"
    @close="$emit('close')"
  >
    <template #icon
      ><icon-waypoint-type v-if="feature.waypointType !== 'misc'" :waypoint-type="feature.waypointType" />
      <fa-icon v-else :icon="isLine ? 'route' : 'map-marker-alt'" />
    </template>
    <template v-if="name || feature.ref || feature.private" #subtitle>
      <span class="camptopo-feature-kind">{{ subtitle }}</span>
    </template>
    <template v-if="feature.osmUrl" #actions>
      <a class="button" :href="feature.osmUrl" target="_blank" rel="noopener">
        {{ $gettext('See on OpenStreetMap') }}
        <fa-icon class="ml-2" icon="external-link-alt" />
      </a>
    </template>
  </document-sheet>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import DocumentSheet from './DocumentSheet.vue';
import type { CampTopoFeature, CampTopoKind } from './map-camptopo-features';

import IconWaypointType from '@/components/generics/icons/IconWaypointType.vue';
import { useGlobalProperties } from '@/js/composables/global-properties';

const props = defineProps<{ feature: CampTopoFeature }>();
defineEmits<{ close: [] }>();

const { $gettext, $language } = useGlobalProperties();

const name = computed(() => {
  const language = $language.current ?? 'en';
  const { names } = props.feature;
  // as the map writes it (the style): the English name for one in another script
  const local = names.name && !/\p{Script=Latin}/u.test(names.name) ? (names['name:en'] ?? names.name) : names.name;
  return names[`name:${language === 'zh_CN' ? 'zh' : language}`] ?? local ?? null;
});

// the types of waypoints of the site where they say it
const waypointType = (type: string) => {
  const translated = $gettext(type, 'waypoint_types');
  return translated.charAt(0).toUpperCase() + translated.slice(1);
};

const kindName = computed(() => {
  const names: Record<CampTopoKind, () => string> = {
    hut: () => waypointType('hut'),
    bivouac: () => $gettext('Bivouac or hut'),
    shelter: () => waypointType('shelter'),
    campsite: () => waypointType('camp_site'),
    peak: () => $gettext('Summit'),
    saddle: () => $gettext('Pass'),
    climbing: () => waypointType('climbing_outdoor'),
    viewpoint: () => $gettext('Viewpoint'),
    spring: () => $gettext('Spring', 'Water'),
    water: () => $gettext('Drinking water'),
    cave: () => waypointType('cave'),
    station: () => $gettext('Train station'),
    guidepost: () => $gettext('Guidepost'),
    rock: () => $gettext('Rock', 'Map feature'),
    viaFerrata: () => $gettext('Via ferrata'),
    path: () => $gettext('Path'),
    track: () => $gettext('Track', 'Map feature'),
    lift: () => $gettext('Lift', 'Map feature'),
  };
  return names[props.feature.kind]();
});

const isLine = computed(() => ['viaFerrata', 'path', 'track', 'lift'].includes(props.feature.kind));

// what it is, under its name; its reference where it has no name, and whether it is private
const subtitle = computed(() =>
  [
    name.value ? kindName.value : null,
    name.value ? null : props.feature.ref,
    props.feature.private ? $gettext('Private access') : null,
  ]
    .filter(Boolean)
    .join(' · ')
);

const tiles = computed(() => [
  ...(props.feature.elevation !== null
    ? [{ key: 'elevation', label: $gettext('Elevation'), value: `${props.feature.elevation} m` }]
    : []),
  // the difficulty of a path, on the hiking scale of the Swiss Alpine Club
  ...(props.feature.sacScale ? [{ key: 'sac', label: $gettext('SAC scale'), value: props.feature.sacScale }] : []),
]);
</script>
