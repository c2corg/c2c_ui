<template>
  <!-- a peak, a hut, a spring, a path... of the CampTopo map clicked or tapped (map-camptopo-features.ts), in the sheet
       of the documents (DocumentSheet.vue): its name in the language of the UI, what it is, a few facts of OpenStreetMap,
       the way to it there, and for a point, to a waypoint of the site there -->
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
    <!-- close to it, but not known to be it -->
    <p v-if="found && !found.samePlace" class="camptopo-feature-nearby">
      <translated-parts :message="$gettext('Nearby waypoint: %{name}')">
        <template #name>
          <!-- its sheet here; the page, in another tab -->
          <a
            :href="router.resolve({ name: 'waypoint', params: { id: found.waypoint.document_id } }).href"
            @click.exact.prevent="$emit('existing-waypoint', found.waypoint)"
            >{{ $documentUtils.getDocumentTitle(found.waypoint, language) }}</a
          >
        </template>
      </translated-parts>
    </p>
    <template v-if="canCreate || feature.osmUrl" #actions>
      <!-- holds the place of the button until it is known whether the waypoint exists -->
      <span v-if="looking" class="button camptopo-feature-looking">
        <span role="status" :aria-label="$gettext('Loading...')">
          <fa-icon icon="hourglass-half" />
        </span>
      </span>
      <button
        v-else-if="found?.samePlace"
        type="button"
        class="button is-primary camptopo-feature-existing"
        @click="$emit('existing-waypoint', found.waypoint)"
      >
        {{ $gettext('See waypoint') }}
      </button>
      <router-link
        v-else-if="location"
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
import { findWaypointAround, newWaypointLocation, type WaypointAround } from './map-camptopo-waypoint';

import TranslatedParts from '@/components/generics/TranslatedParts.vue';
import IconWaypointType from '@/components/generics/icons/IconWaypointType.vue';
import { useGlobalProperties } from '@/js/composables/global-properties';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

const props = defineProps<{ feature: CampTopoFeature; openInNewTab?: boolean }>();
defineEmits<{ close: []; 'existing-waypoint': [waypoint: C2cDocument] }>();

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

// a point has a place for one, and the form of a new one asks to be signed in
const canCreate = computed(() => !!props.feature.lonLat && $user.isLogged);
const location = computed(() =>
  canCreate.value ? newWaypointLocation(props.feature, name.value, language.value) : null
);

// whether there is one already is asked as soon as the card opens
const looking = ref(false);
const found = shallowRef<WaypointAround | null>(null);
let request: AbortController | null = null;

async function lookUp() {
  request?.abort();
  request = null;
  found.value = null;
  looking.value = canCreate.value;
  if (!canCreate.value) return;
  const current = (request = new AbortController());
  // without an answer, the form is offered all the same: its map shows the waypoints around
  const answer = await findWaypointAround(props.feature, language.value, current.signal).catch(() => null);
  // the card closed, or showing another feature
  if (current !== request) return;
  found.value = answer;
  looking.value = false;
}
watch([() => props.feature, canCreate], lookUp, { immediate: true });
onBeforeUnmount(() => {
  request?.abort();
  request = null;
});
</script>

<style scoped>
.camptopo-feature-nearby {
  font-size: 0.9rem;
}

/* a button not seen, for the size of the one to come: only the hourglass in it is */
.camptopo-feature-looking.button {
  visibility: hidden;

  > span {
    visibility: visible;
    color: var(--c2c-grey);
    opacity: 0.6;
  }
}
</style>
