<template>
  <!-- the sheet of a document tapped in the map (DocumentSheet.vue), by type: what the list the map comes from gives is
       shown at once; the full document then brings the first image, the summary, and for a waypoint the public
       transport and its routes -->
  <document-sheet
    class="map-document-sheet"
    :title="title"
    :to="location"
    :tiles="tiles"
    :summary="summary"
    :thumbnail="thumbnail"
    :open-in-new-tab="openInNewTab"
    :opening="opening"
    @close="$emit('close')"
    @open="$emit('open')"
  >
    <template #icon>
      <icon-waypoint-type
        v-if="document.type === 'w' && document.waypoint_type"
        :waypoint-type="document.waypoint_type"
      />
      <icon-document v-else-if="documentType" :document-type="documentType" />
    </template>

    <template #subtitle>{{ subtitle }}</template>

    <template #tile-value="{ tile }">
      <document-rating v-if="tile.key === 'ratings'" :document="document" />
      <template v-else-if="tile.key === 'condition'">
        <marker-condition :condition="document.condition_rating" />
        {{ tile.value }}
      </template>
      <template v-else>{{ tile.value }}</template>
    </template>

    <template v-if="hasMeta" #meta>
      <activities v-if="document.activities" :activities="document.activities" class="is-size-5" />
      <span
        v-if="document.orientations && document.orientations.length"
        :title="$gettext('orientations')"
        class="document-sheet-orientations"
      >
        <fa-icon icon="compass" />
        {{ document.orientations.join(', ') }}
      </span>
      <marker-gps-trace v-if="document.geometry?.has_geom_detail" />
      <span v-if="document.img_count">
        <marker-image-count :image-count="document.img_count" />
        {{ document.img_count }}
      </span>
      <marker-soft-mobility v-if="document.type === 'o' && document.public_transport" />
      <span v-if="reachable" class="map-document-sheet-transit" :title="$gettext('Accessible by public transport')">
        <fa-icon icon="bus" />
      </span>
      <marker-quality v-if="document.quality" :quality="document.quality" />
    </template>

    <section v-if="document.type === 'w'" class="map-document-sheet-routes">
      <h3 v-if="routes.length">{{ $gettext('Routes') }}</h3>
      <ul v-if="routes.length">
        <li v-for="routeDoc of routes" :key="routeDoc.document_id">
          <router-link
            :to="{ name: 'route', params: { id: routeDoc.document_id } }"
            :target="openInNewTab ? '_blank' : undefined"
            >{{ routeTitle(routeDoc) }}</router-link
          >
          <span class="map-document-sheet-route-facts">
            <document-rating :document="routeDoc" />
            <span v-if="routeDoc.height_diff_up" :title="$gettext('height_diff_up')">
              <icon-height-diff-up />
              {{ routeDoc.height_diff_up }}&nbsp;m
            </span>
          </span>
        </li>
        <li v-if="hasMoreRoutes" class="map-document-sheet-more">
          <button
            ref="moreButton"
            type="button"
            class="button is-small"
            :disabled="loadingRoutes"
            @click="loadRoutes(MORE_ROUTES)"
          >
            {{ $gettext('More routes') }}
          </button>
        </li>
      </ul>
    </section>

    <template v-if="$slots.actions" #actions><slot name="actions" /></template>
  </document-sheet>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue';
import { useRoute } from 'vue-router';

import DocumentSheet, { type SheetTile } from './DocumentSheet.vue';

import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import transportService from '@/js/apis/transport-service';
import { useGlobalProperties } from '@/js/composables/global-properties';
import type { Image } from '@/js/image-urls';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

const props = defineProps<{
  /** What the list gives: a route, an outing, a waypoint... */
  document: C2cDocument;
  openInNewTab?: boolean;
  /** Just opened by a tap: the click that follows it is ignored */
  opening?: boolean;
}>();
defineEmits<{ close: []; open: [] }>();

defineSlots<{ actions?: () => unknown }>();

const { $gettext, $documentUtils, $dateUtils, $filters, $language } = useGlobalProperties();
const route = useRoute();

// the routes of a waypoint: the first ones, then more by pages
const FIRST_ROUTES = 3;
const MORE_ROUTES = 10;

const documentType = computed(() => $documentUtils.getDocumentType(props.document.type));
const location = computed(() => ({ name: documentType.value, params: { id: props.document.document_id } }));
const lang = () => route.params.lang as string | undefined;
const title = computed(() => $documentUtils.getDocumentTitle(props.document, lang()));
const routeTitle = (document: C2cDocument) => $documentUtils.getDocumentTitle(document, lang());

// --- the full document, and what comes of it ---

const full = shallowRef<C2cDocument | null>(null);
const reachable = ref(false);
const routes = shallowRef<C2cDocument[]>([]);
const routesTotal = ref<number | null>(null);
const loadingRoutes = ref(false);
let fullRequest: AbortController | undefined;
let routesRequest: AbortController | undefined;

const thumbnail = computed(() => (full.value?.associations?.images?.[0] as Image | undefined) ?? null);

const summary = computed(() => {
  const locale = $documentUtils.getLocaleSmart(full.value ?? props.document, lang()) as { summary?: string } | null;
  return locale?.summary ? $filters.stripMarkdown(locale.summary) : '';
});

const hasMoreRoutes = computed(() => routesTotal.value !== null && routes.value.length < routesTotal.value);

// the waypoints (the document, or those associated to it) a stop can be near: the access ones
function accessWaypoints(waypoint: C2cDocument): number[] {
  if (waypoint.waypoint_type === 'access') return [waypoint.document_id!];
  const associations = waypoint.associations;
  return [...(associations?.waypoints ?? []), ...(associations?.waypoint_children ?? [])]
    .filter((associated) => associated.waypoint_type === 'access')
    .map((associated) => associated.document_id!);
}

async function checkTransport(waypoint: C2cDocument, signal: AbortSignal) {
  for (const id of accessWaypoints(waypoint)) {
    try {
      if (await transportService.isReachable(id)) {
        if (!signal.aborted) reachable.value = true;
        return;
      }
    } catch {
      // the next one
    }
    if (signal.aborted) return;
  }
}

function loadFull() {
  const { document } = props;
  const service = c2c[documentType.value] as DocumentService | undefined;
  if (!service?.get) return;
  const request = (fullRequest = new AbortController());
  service.get(document.document_id!, $language.current, request.signal).then(({ data }) => {
    // a request for the document tapped before
    if (request.signal.aborted) return;
    full.value = data as C2cDocument;
    if (document.type === 'w') void checkTransport({ ...document, ...full.value }, request.signal);
  });
}

function loadRoutes(count: number) {
  if (loadingRoutes.value) return;
  const request = (routesRequest ??= new AbortController());
  loadingRoutes.value = true;
  (c2c.route as DocumentService)
    .getAll(
      { w: props.document.document_id, offset: routes.value.length, limit: count, pl: $language.current },
      request.signal
    )
    .then(({ data }) => {
      if (request.signal.aborted) return;
      routes.value = [...routes.value, ...data.documents];
      routesTotal.value = data.total;
      loadingRoutes.value = false;
    })
    .catch(() => {
      if (!request.signal.aborted) {
        // the end of the list: no more tries until the next tap
        routesTotal.value = routes.value.length;
        loadingRoutes.value = false;
      }
    });
}

// a new document (another point tapped): the answers of the previous one are dropped
function reset() {
  fullRequest?.abort();
  routesRequest?.abort();
  routesRequest = undefined;
  full.value = null;
  reachable.value = false;
  routes.value = [];
  routesTotal.value = null;
  loadingRoutes.value = false;
  loadFull();
  if (props.document.type === 'w') loadRoutes(FIRST_ROUTES);
}

watch(() => `${props.document.type}-${props.document.document_id}`, reset, { immediate: true });
onBeforeUnmount(() => {
  fullRequest?.abort();
  routesRequest?.abort();
});

// the button "More routes" comes into view as the list is scrolled: the next page
const moreButton = useTemplateRef<HTMLElement>('moreButton');
let observer: IntersectionObserver | undefined;
onMounted(() => {
  if (typeof IntersectionObserver === 'undefined') return;
  observer = new IntersectionObserver((entries) => {
    if (entries.some((entry) => entry.isIntersecting) && hasMoreRoutes.value) loadRoutes(MORE_ROUTES);
  });
  watch(moreButton, (element, previous) => {
    if (previous) observer!.unobserve(previous);
    if (element) observer!.observe(element);
  });
  if (moreButton.value) observer.observe(moreButton.value);
});
onBeforeUnmount(() => observer?.disconnect());

// --- what is shown, by type ---

const area = computed(() => $documentUtils.getSortedAreaList(props.document));

const subtitle = computed(() => {
  const { document } = props;
  const parts: string[] = [];
  if (document.type === 'w') {
    parts.push($filters.uppercaseFirstLetter($gettext(document.waypoint_type!, 'waypoint_types')));
  } else if (documentType.value) {
    parts.push($filters.uppercaseFirstLetter($gettext(documentType.value)));
  }
  if (document.type === 'o') {
    if (document.date_end) parts.push($dateUtils.toLocalizedString(document.date_end, 'll'));
    const author = (document.author as { name?: string } | null | undefined)?.name;
    if (author) parts.push($filters.uppercaseFirstLetter(author));
  } else if (area.value) {
    parts.push(area.value);
  }
  return parts.join(' · ');
});

const metres = (value: number | null | undefined) => (value || value === 0 ? `${value} m` : undefined);

const tiles = computed<SheetTile[]>(() => {
  const { document } = props;
  const tile = (key: string, label: string, value: string | undefined): SheetTile[] =>
    value === undefined ? [] : [{ key, label, value }];
  switch (document.type) {
    case 'r':
      return [
        { key: 'ratings', label: $gettext('ratings') },
        ...tile('elevation_max', $gettext('elevation_max'), metres(document.elevation_max)),
        ...tile(
          'height_diff_up',
          $gettext('height_diff_up'),
          document.height_diff_up ? metres(document.height_diff_up) : undefined
        ),
      ];
    case 'o':
      return [
        ...tile(
          'condition',
          $gettext('condition_rating'),
          document.condition_rating ? $gettext(document.condition_rating, 'condition_ratings') : undefined
        ),
        { key: 'ratings', label: $gettext('ratings') },
        ...tile(
          'height_diff_up',
          $gettext('height_diff_up'),
          document.height_diff_up ? metres(document.height_diff_up) : undefined
        ),
      ];
    case 'w':
      return [
        ...tile('elevation', $gettext('elevation'), metres(document.elevation)),
        ...tile(
          'quality',
          $gettext('quality'),
          document.quality ? $gettext(document.quality, 'quality_types') : undefined
        ),
      ];
    default:
      return [];
  }
});

// the markers under the tiles (a waypoint shows its quality as a tile)
const hasMeta = computed(() => {
  const { document } = props;
  return (
    !!document.activities ||
    !!document.orientations?.length ||
    !!document.geometry?.has_geom_detail ||
    !!document.img_count ||
    !!document.public_transport ||
    reachable.value ||
    (document.type !== 'w' && !!document.quality)
  );
});
</script>

<style scoped>
.map-document-sheet-routes {
  h3 {
    margin: 0 0 0.3rem;
    font-size: 0.85rem;
    font-weight: 700;
  }

  /* three rows, the others by scrolling */
  ul {
    max-height: 7.5rem;
    margin: 0;
    padding: 0;
    overflow-y: auto;
    list-style: none;
  }

  li {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0 0.8rem;
    min-height: 2.5rem;
    padding: 0.35rem 0;
    border-bottom: 1px solid var(--c2c-white-ter);
  }
}

.map-document-sheet-route-facts {
  display: flex;
  gap: 0.8rem;
  font-size: 0.85rem;
  white-space: nowrap;
}

.map-document-sheet-more {
  justify-content: center;
}

.map-document-sheet-transit {
  color: var(--c2c-green);
}
</style>
