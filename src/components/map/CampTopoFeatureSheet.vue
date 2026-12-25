<template>
  <!-- a peak, a hut, a spring, a path... of the CampTopo map clicked or tapped (map-camptopo-features.ts), in the sheet
       of the documents (DocumentSheet.vue): its name in the language of the UI, what it is, a few facts of OpenStreetMap,
       the way to it there, and for a point, to a waypoint of the site there. A point shows its title only until the site
       has said whether it has a waypoint of it: the sheet of that one then takes the place of the card -->
  <document-sheet
    class="map-document-sheet camptopo-feature-sheet"
    :title="name || kindName"
    :tiles="looking ? [] : tiles"
    @close="$emit('close')"
  >
    <template #icon
      ><icon-waypoint-type v-if="feature.waypointType !== 'misc'" :waypoint-type="feature.waypointType" />
      <fa-icon v-else :icon="isLine ? 'route' : 'map-marker-alt'" />
    </template>
    <template v-if="name || feature.ref || feature.private" #subtitle>
      <span class="camptopo-feature-kind">{{ subtitle }}</span>
    </template>
    <!-- close to it, but not known to be it -->
    <p v-if="nearby" class="camptopo-feature-nearby">
      <translated-parts :message="$gettext('Nearby waypoint: %{name}')">
        <template #name>
          <!-- its sheet here; the page, in another tab -->
          <a
            :href="router.resolve({ name: 'waypoint', params: { id: nearby.document_id } }).href"
            @click.exact.prevent="$emit('open-waypoint', nearby)"
            >{{ $documentUtils.getDocumentTitle(nearby, language) }}</a
          >
        </template>
      </translated-parts>
    </p>
    <template v-if="!looking && (location || feature.osmUrl)" #actions>
      <router-link
        v-if="location"
        class="button is-primary camptopo-feature-create"
        :to="location"
        :target="openInNewTab ? '_blank' : undefined"
      >
        <fa-icon class="mr-2" icon="plus" />
        {{ $gettext('Create waypoint') }}
      </router-link>
      <a v-if="feature.osmUrl" class="button" :href="feature.osmUrl" target="_blank" rel="noopener">
        {{ $gettext('See on OpenStreetMap') }}
        <fa-icon class="ml-2" icon="external-link-alt" />
      </a>
    </template>
  </document-sheet>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import { useRouter } from 'vue-router';

import DocumentSheet from './DocumentSheet.vue';
import type { CampTopoFeature, CampTopoKind } from './map-camptopo-features';
import { findWaypointAround, newWaypointLocation } from './map-camptopo-waypoint';

import TranslatedParts from '@/components/generics/TranslatedParts.vue';
import IconWaypointType from '@/components/generics/icons/IconWaypointType.vue';
import { useGlobalProperties } from '@/js/composables/global-properties';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

const props = defineProps<{ feature: CampTopoFeature; openInNewTab?: boolean }>();
const emit = defineEmits<{
  close: [];
  /** The waypoint of the point, found: its sheet takes the place of the card */
  'waypoint-found': [waypoint: C2cDocument];
  /** The link to a waypoint nearby, clicked */
  'open-waypoint': [waypoint: C2cDocument];
}>();

const { $gettext, $language, $user, $documentUtils } = useGlobalProperties();
const router = useRouter();

const language = computed(() => $language.current ?? 'en');

const name = computed(() => {
  const { names } = props.feature;
  // as the map writes it (the style): the English name for one in another script
  const local = names.name && !/\p{Script=Latin}/u.test(names.name) ? (names['name:en'] ?? names.name) : names.name;
  return names[`name:${language.value === 'zh_CN' ? 'zh' : language.value}`] ?? local ?? null;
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

// --- the waypoint of the site (map-camptopo-waypoint.ts) ---

// how long the card waits for the site before it shows without it
const PATIENCE_MS = 3000;

// a point has a place for a new one, and its form asks to be signed in
const location = computed(() =>
  props.feature.lonLat && $user.isLogged ? newWaypointLocation(props.feature, name.value, language.value) : null
);

// whether the site has the waypoint of a point is asked as soon as the card opens, for every visitor
const looking = ref(false);
const nearby = shallowRef<C2cDocument | null>(null);
let request: AbortController | null = null;
let patience: ReturnType<typeof setTimeout> | undefined;

function stopLooking() {
  clearTimeout(patience);
  request?.abort();
  request = null;
  looking.value = false;
}

async function lookUp() {
  stopLooking();
  nearby.value = null;
  const { feature } = props;
  if (!feature.lonLat) return;
  const current = (request = new AbortController());
  looking.value = true;
  // an answer too long to come is dropped: the card does not change once it is read
  patience = setTimeout(stopLooking, PATIENCE_MS);
  const found = await findWaypointAround(feature, language.value, current.signal).catch(() => null);
  // the card closed, showing another feature, or no longer waiting
  if (current !== request) return;
  if (found?.samePlace) {
    // the card stays as it is until the sheet of the waypoint has taken its place
    clearTimeout(patience);
    emit('waypoint-found', found.waypoint);
    return;
  }
  stopLooking();
  nearby.value = found?.waypoint ?? null;
}
watch(() => props.feature, lookUp, { immediate: true });
onBeforeUnmount(stopLooking);
</script>

<style scoped>
.camptopo-feature-nearby {
  font-size: 0.9rem;
}
</style>
