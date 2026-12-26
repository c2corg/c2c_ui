<template>
  <!-- the sheet of a document clicked or tapped in the map (DocumentSheet.vue), by type, with what its page answers
       first: how hard, how high, is it in condition (the last outings), how to get there (public transport), and for a
       waypoint which routes start there. The map's data shows at once; the full document (one request) brings the
       rest -->
  <document-sheet
    class="map-document-sheet"
    :class="{ 'is-orientations-only': orientationsOnly }"
    :title="title"
    :to="location"
    :tiles="tiles"
    :summary="summary"
    :thumbnail="picture ? null : firstImage"
    :open-in-new-tab="openInNewTab"
    :opening="opening"
    @close="$emit('close')"
    @open="$emit('open')"
  >
    <template v-if="$slots.back" #back><slot name="back" /></template>

    <template #icon>
      <icon-waypoint-type
        v-if="document.type === 'w' && document.waypoint_type"
        :waypoint-type="document.waypoint_type"
      />
      <!-- a route, an outing: its main activity tells more than its type -->
      <icon-activity
        v-else-if="merged.activities?.length"
        :activity="merged.activities[0]"
        class="map-document-sheet-activity"
      />
      <icon-document v-else-if="documentType" :document-type="documentType" />
    </template>

    <!-- one line, if it has something to tell: the range or the date, then the small facts as icons. The orientations
         are a tile when the sheet has room for 4 (they stay here when it has not) -->
    <template v-if="hasSubtitle" #subtitle>
      <span v-if="subtitle" class="map-document-sheet-subtitle-text">{{ subtitle }}</span>
      <activities
        v-if="(merged.activities?.length ?? 0) > 1"
        :activities="merged.activities!.slice(1)"
        class="has-text-secondary"
      />
      <span
        v-if="orientationsInSubtitle"
        :title="$gettext('orientations')"
        :class="{ 'map-document-sheet-orientations': orientationsTileIndex === 3 }"
      >
        <fa-icon icon="compass" />
        {{ merged.orientations?.join(', ') }}
      </span>
      <marker-gps-trace v-if="merged.geometry?.has_geom_detail" />
      <span v-if="merged.img_count">
        <marker-image-count :image-count="merged.img_count" />
        {{ merged.img_count }}
      </span>
    </template>

    <template #tile-value="{ tile }">
      <document-rating v-if="tile.key === 'ratings'" :document="merged" />
      <template v-else-if="tile.key === 'condition'">
        <marker-condition :condition="merged.condition_rating" />
        {{ tile.value }}
      </template>
      <template v-else>{{ tile.value }}</template>
    </template>

    <template v-if="hasMeta" #meta>
      <span class="map-document-sheet-transit">
        <img src="@/assets/img/boxes/public_transport.svg" alt="" />
        {{
          document.type === 'o' && merged.public_transport
            ? $gettext('Soft mobility outing')
            : $gettext('Accessible by public transport')
        }}
      </span>
    </template>

    <!-- an image: itself, as large as the sheet, a link to its page -->
    <router-link
      v-if="picture"
      :to="location"
      :target="target"
      class="map-document-sheet-picture"
      :aria-label="title"
      @click="onLinkClick"
    >
      <thumbnail :img="picture" size="MI" sizes="(max-width: 37.5rem) 100vw, 37.5rem" alt="" />
    </router-link>

    <!-- the elevation profile of the track, once the full document is there (the map's one is 2D); the map shows the
         point under the cursor -->
    <elevation-profile v-if="profileDocument" :document="profileDocument" class="map-document-sheet-profile" />

    <!-- the routes that start from a waypoint -->
    <section v-if="routes.length" class="map-document-sheet-section">
      <h3>{{ $gettext('Routes') }} · {{ routesTotal }}</h3>
      <router-link
        v-for="routeDoc of routes.slice(0, SHOWN)"
        :key="routeDoc.document_id"
        :to="{ name: 'route', params: { id: routeDoc.document_id } }"
        :target="target"
        class="map-document-sheet-row"
        @click="onLinkClick"
      >
        <span class="map-document-sheet-row-icon">
          <icon-activity v-if="routeDoc.activities?.length" :activity="routeDoc.activities[0]" />
        </span>
        <span class="map-document-sheet-row-text">
          <span class="map-document-sheet-row-title">{{ titleOf(routeDoc) }}</span>
          <small>
            <document-rating :document="routeDoc" />
            <span v-if="routeDoc.height_diff_up"
              >&ensp;<icon-height-diff-up /> {{ routeDoc.height_diff_up }}&nbsp;m</span
            >
          </small>
        </span>
      </router-link>
      <router-link
        v-if="routesTotal > SHOWN"
        :to="{ name: 'routes', query: { w: document.document_id } }"
        :target="target"
        class="map-document-sheet-all"
        @click="onLinkClick"
      >
        {{ $gettext('show all') }} <fa-icon icon="angle-right" />
      </router-link>
    </section>

    <!-- is it in condition: the last outings, with the first words of their conditions -->
    <section v-if="outings.length" class="map-document-sheet-section">
      <h3>{{ $gettext('Last outings') }} · {{ outingsTotal }}</h3>
      <router-link
        v-for="outing of outings.slice(0, SHOWN_OUTINGS)"
        :key="outing.document_id"
        :to="{ name: 'outing', params: { id: outing.document_id } }"
        :target="target"
        class="map-document-sheet-row"
        @click="onLinkClick"
      >
        <span class="map-document-sheet-row-icon"><marker-condition :condition="outing.condition_rating" /></span>
        <span class="map-document-sheet-row-text">
          <!-- in the sheet of a route, the outings have its title: who went there instead -->
          <span v-if="document.type === 'r'" class="map-document-sheet-row-title">
            {{ $dateUtils.toLocalizedString(outing.date_end, 'll') }}
            <span v-if="authorOf(outing)" class="map-document-sheet-author">· {{ authorOf(outing) }}</span>
          </span>
          <span v-else class="map-document-sheet-row-title">{{ titleOf(outing) }}</span>
          <!-- eslint-disable-next-line vue/no-v-html: sanitized by renderInlineMarkdown -->
          <small v-if="conditionsOf(outing)" v-html="conditionsOf(outing)" class="map-document-sheet-conditions" />
        </span>
        <span v-if="document.type !== 'r'" class="map-document-sheet-row-end">{{ shortDate(outing.date_end) }}</span>
      </router-link>
      <router-link
        v-if="outingsTotal > SHOWN_OUTINGS"
        :to="{ name: 'outings', query: { [document.type!]: document.document_id } }"
        :target="target"
        class="map-document-sheet-all"
        @click="onLinkClick"
      >
        {{ $gettext('show all') }} <fa-icon icon="angle-right" />
      </router-link>
    </section>

    <!-- in the header, an icon: a button of text under the facts took a row of its own -->
    <template v-if="$slots.actions" #head-actions><slot name="actions" :document="full" /></template>
  </document-sheet>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, shallowRef, watch } from 'vue';
import { useRoute } from 'vue-router';

import DocumentSheet, { type SheetTile } from './DocumentSheet.vue';

import Thumbnail from '@/components/generics/Thumbnail.vue';
import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import { useGlobalProperties } from '@/js/composables/global-properties';
import type { Image } from '@/js/image-urls';
import { renderInlineMarkdown } from '@/js/inline-markdown';
import { formatDistance } from '@/js/length-format';
import { opensInNewTab } from '@/js/new-tab';
import { documentLocation, type C2cDocument } from '@/js/vue-plugins/document-utils';

const props = defineProps<{
  /** What the list gives: a route, an outing, a waypoint... */
  document: C2cDocument;
  openInNewTab?: boolean;
  /** Just opened by a tap: the click that follows it is ignored */
  opening?: boolean;
}>();
const emit = defineEmits<{ close: []; open: [] }>();

// a chunk of its own (d3): only a sheet of a track needs it
const ElevationProfile = defineAsyncComponent(() => import('@/views/document/utils/boxes/ElevationProfile.vue'));

defineSlots<{
  // `document` is the full document, null until the page has answered
  actions?: (props: { document: C2cDocument | null }) => unknown;
  back?: () => unknown;
}>();

const { $gettext, $ngettext, $documentUtils, $dateUtils, $filters, $language } = useGlobalProperties();
const route = useRoute();

// the first routes and outings; the others in their list
const SHOWN = 3;
const SHOWN_OUTINGS = 2;

const documentType = computed(() => $documentUtils.getDocumentType(props.document.type));
const location = computed(() => documentLocation(props.document));
const target = computed(() => (props.openInNewTab ? '_blank' : undefined));
// a link followed here: the parents are told (the map closes the sheet, which may stay on the same list page)
function onLinkClick(event: MouseEvent) {
  if (!props.openInNewTab && !opensInNewTab(event)) emit('open');
}
const lang = () => route.params.lang as string | undefined;
const title = computed(() => $documentUtils.getDocumentTitle(props.document, lang()));
const titleOf = (document: C2cDocument) => $documentUtils.getDocumentTitle(document, lang());
const shortDate = (date: unknown) => (date ? $dateUtils.toLocalizedString(date as string, 'D MMM YY') : '');

// --- the full document, and what comes of it ---

type Page = { documents: C2cDocument[]; total: number };
const full = shallowRef<C2cDocument | null>(null);
let request: AbortController | undefined;

// the map gives a short document (an associated one has no capacity, no prominence...): the full one once it comes,
// with the map's geometry (has_geom_detail is a flag of the lists)
const merged = computed<C2cDocument>(() =>
  full.value
    ? { ...props.document, ...full.value, geometry: props.document.geometry ?? full.value.geometry }
    : props.document
);
const associations = computed(
  () => (full.value?.associations ?? {}) as { images?: Image[]; recent_outings?: Page; all_routes?: Page }
);
// public transport: the rating of the editors (a route's comes from its access waypoints; 'unknown service' is the
// default of a route without any). TODO: whether a stop is near, as the box of the page, once the API serves it with
// the document: https://github.com/c2corg/v6_api/issues/2853
const SERVED = ['good service', 'seasonal service', 'poor service', 'nearby service'];
const reachable = computed(() => SERVED.includes(merged.value.public_transportation_rating ?? ''));
// a route or an outing with a track: its profile, from the full document
const profileDocument = computed(() =>
  ['r', 'o'].includes(props.document.type ?? '') && full.value?.geometry?.geom_detail ? full.value : null
);
const firstImage = computed(() => associations.value.images?.[0] ?? null);
// an image document is its own picture (the list gives its file)
const picture = computed(() =>
  props.document.type === 'i' && merged.value.filename ? (merged.value as unknown as Image) : null
);

// the routes of a waypoint (as its page: no single-pitch crag, unless it is a climbing site)
const routes = computed(() =>
  (associations.value.all_routes?.documents ?? []).filter(
    (routeDoc) => props.document.waypoint_type === 'climbing_outdoor' || routeDoc.climbing_outdoor_type !== 'single'
  )
);
const routesTotal = computed(() => associations.value.all_routes?.total ?? 0);
const outings = computed(() =>
  (associations.value.recent_outings?.documents ?? []).filter((outing) => outing.quality !== 'empty')
);
const outingsTotal = computed(() => associations.value.recent_outings?.total ?? 0);

const authorOf = (outing: C2cDocument) => (outing.author as { name?: string } | null | undefined)?.name;
const conditionsOf = (outing: C2cDocument) =>
  renderInlineMarkdown((outing.locales?.[0] as { conditions?: string | null } | undefined)?.conditions);

// an outing: its conditions, what one reads it for; the others: their summary
const summary = computed(() => {
  const locale = $documentUtils.getLocaleSmart(full.value ?? props.document, lang()) as {
    summary?: string | null;
    conditions?: string | null;
  } | null;
  const text = props.document.type === 'o' ? locale?.conditions || locale?.summary : locale?.summary;
  return text ? $filters.stripMarkdown(text) : '';
});

async function load() {
  request?.abort();
  full.value = null;
  const service = c2c[documentType.value] as DocumentService | undefined;
  if (!service?.get) return;
  const current = (request = new AbortController());
  let data: C2cDocument;
  try {
    ({ data } = await service.get(props.document.document_id!, $language.current, current.signal));
  } catch {
    // what the map gives stays shown
    return;
  }
  // a request for the document tapped before
  if (current.signal.aborted) return;
  full.value = data;
}

watch(() => `${props.document.type}-${props.document.document_id}`, load, { immediate: true });
onBeforeUnmount(() => request?.abort());

// --- what is shown, by type ---

const subtitle = computed(() => {
  // the merged one: the areas of the full document, when the map gave none
  const document = merged.value;
  const parts: string[] = [];
  if (document.type === 'w') {
    // the altitude first: a long type (translated) is cut off at the end of the line
    if (document.elevation) parts.push(`${document.elevation} m`);
    parts.push($filters.uppercaseFirstLetter($gettext(document.waypoint_type!, 'waypoint_types')));
  }
  if (document.type === 'o') {
    if (document.date_end) parts.push($dateUtils.toLocalizedString(document.date_end, 'll'));
    const author = authorOf(document);
    if (author) parts.push(author);
  } else {
    // the range, the most precise area: the others are on the page (an associated document's areas may be bare ids)
    const area = document.areas?.find((a) => a.area_type === 'range') ?? document.areas?.[0];
    const name = area ? $documentUtils.getDocumentTitle(area as C2cDocument, lang()) : '';
    if (name) parts.push(name);
  }
  return parts.join(' · ');
});

const metres = (value: unknown) => (typeof value === 'number' && value !== 0 ? `${value} m` : undefined);
const kilometres = (value: unknown) =>
  typeof value === 'number' && value > 0 ? formatDistance(value, $language.current) : undefined;
const range = (min: unknown, max: unknown, unit = '') =>
  min && max && min !== max ? `${min}–${max}${unit}` : min || max ? `${min || max}${unit}` : undefined;

// '2–3 days', '10+ days': the plural form is the one of the last number
const days = (text: string | undefined, last: string | undefined) =>
  text && $ngettext('%{n} day', '%{n} days', parseInt(last ?? text, 10), { n: text });

type Candidate = [string, string, string | undefined];

// what a reader of each kind of route looks for first, most important first; a fact the document does not have is
// skipped, the next one takes its place (a page that shows 3 or 4 facts, never an empty one)
const WINTER = ['skitouring', 'snowshoeing'];
const CLIMBING = ['rock_climbing', 'ice_climbing', 'snow_ice_mixed'];
const WALKING = ['hiking', 'mountain_biking', 'via_ferrata', 'slacklining', 'paragliding'];
const routeOrder = (activities: string[] = []) => {
  const main = activities[0] ?? '';
  if (WINTER.includes(main))
    return ['ratings', 'height_diff_up', 'elevation_max', 'orientations', 'route_length', 'durations'];
  if (CLIMBING.includes(main))
    return ['ratings', 'height_diff_difficulties', 'route_length', 'height_diff_up', 'durations', 'orientations'];
  if (WALKING.includes(main))
    return ['ratings', 'height_diff_up', 'durations', 'route_length', 'elevation_max', 'orientations'];
  // alpine: the climb, the top, the time it takes, and what is hard in it
  return ['ratings', 'height_diff_up', 'elevation_max', 'durations', 'height_diff_difficulties', 'orientations'];
};

// at most 4 facts (the 4th only when the sheet is wide: DocumentSheet.vue); none is shown empty (the altitude of a
// waypoint is in its subtitle)
const TILES = 4;
const tiles = computed<SheetTile[]>(() => {
  const d = merged.value;
  const candidates: Candidate[] = [];
  const ratings: Candidate = ['ratings', $gettext('ratings'), $documentUtils.hasRating(d) ? '' : undefined];
  const orientations: Candidate = ['orientations', $gettext('orientations'), d.orientations?.join(', ') || undefined];
  switch (d.type) {
    case 'r': {
      const all: Record<string, Candidate> = {
        ratings,
        height_diff_up: ['height_diff_up', $gettext('height_diff_up'), metres(d.height_diff_up)],
        height_diff_difficulties: [
          'height_diff_difficulties',
          $gettext('height_diff_difficulties'),
          metres(d.height_diff_difficulties),
        ],
        elevation_max: ['elevation_max', $gettext('elevation_max'), metres(d.elevation_max)],
        route_length: ['route_length', $gettext('route_length'), kilometres(d.route_length)],
        durations: [
          'durations',
          $gettext('durations'),
          days(range(d.durations?.[0], d.durations?.at(-1)), d.durations?.at(-1)),
        ],
        orientations,
      };
      candidates.push(...routeOrder(d.activities ?? undefined).map((key) => all[key]));
      break;
    }
    case 'o':
      candidates.push(
        [
          'condition',
          $filters.uppercaseFirstLetter($gettext('conditions')),
          d.condition_rating ? $gettext(d.condition_rating, 'condition_ratings') : undefined,
        ],
        ratings,
        ['height_diff_up', $gettext('height_diff_up'), metres(d.height_diff_up)],
        ['elevation_max', $gettext('elevation_max'), metres(d.elevation_max)],
        ['length_total', $gettext('length_total'), kilometres(d.length_total)]
      );
      break;
    case 'w':
      candidates.push(
        ['prominence', $gettext('prominence'), metres(d.prominence)],
        d.capacity_staffed
          ? ['capacity', $gettext('capacity_staffed'), String(d.capacity_staffed)]
          : ['capacity', $gettext('capacity'), d.capacity?.toString()],
        ['climbing_rating', $gettext('climbing rating'), range(d.climbing_rating_min, d.climbing_rating_max)],
        ['height', $gettext('height'), range(d.height_min, d.height_max, ' m')]
      );
      break;
  }
  return candidates
    .filter(([, , value]) => value !== undefined)
    .slice(0, TILES)
    .map(([key, label, value]) => ({ key, label, value }));
});

// the orientations: a tile; as the 4th one, which a narrow sheet does not show, they are in the subtitle too
const orientationsTileIndex = computed(() => tiles.value.findIndex((tile) => tile.key === 'orientations'));
const orientationsInSubtitle = computed(
  () => !!merged.value.orientations?.length && (orientationsTileIndex.value < 0 || orientationsTileIndex.value === 3)
);
// the subtitle is a line only if it has something to tell; if it is only the orientations of the 4th tile, a sheet that
// shows that tile has no line (CSS)
const orientationsOnly = computed(
  () =>
    orientationsTileIndex.value === 3 &&
    !subtitle.value &&
    (merged.value.activities?.length ?? 0) <= 1 &&
    !merged.value.geometry?.has_geom_detail &&
    !merged.value.img_count
);

const hasSubtitle = computed(
  () =>
    !!subtitle.value ||
    (merged.value.activities?.length ?? 0) > 1 ||
    orientationsInSubtitle.value ||
    !!merged.value.geometry?.has_geom_detail ||
    !!merged.value.img_count
);

// the meta row: public transport only, the other facts are icons in the subtitle
const hasMeta = computed(() => reachable.value || (merged.value.type === 'o' && !!merged.value.public_transport));
</script>

<style scoped>
/* centred, its own shape, as large as the sheet and the MI thumbnail allow */
.map-document-sheet-picture {
  display: block;

  :deep(img) {
    display: block;
    max-width: 100%;
    max-height: 22rem;
    margin: 0 auto;
    border-radius: 8px;
  }
}

/* the activity icons are round already: one fills the circle of the icon */
.map-document-sheet :deep(.document-sheet-icon:has(.map-document-sheet-activity)) {
  background: none;
  font-size: 2.3rem;
}

/* the orientations are a tile of a sheet wide enough for the 4th fact: DocumentSheet.vue hides it up to 22rem (included),
   so this one only above; and a subtitle that is only them is not a row at all */
@container (width > 22rem) {
  .map-document-sheet-orientations {
    display: none;
  }

  .map-document-sheet.is-orientations-only :deep(.document-sheet-subtitle) {
    display: none;
  }
}

/* low: the sheet has room for little else */
.map-document-sheet-profile :deep(.elevation-profile-chart) {
  height: 140px;
}

.map-document-sheet-transit {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.1rem 0.6rem 0.1rem 0.15rem;
  border-radius: 1rem;
  background: var(--c2c-green);
  color: white;
  font-size: 0.8rem;
  font-weight: 600;

  img {
    width: 1.4rem;
    height: 1.4rem;
    padding: 0.15rem;
  }
}

.map-document-sheet-section {
  h3 {
    margin: 0 0 0.2rem;
    color: var(--c2c-grey);
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
}

/* a row per document, a finger high: icon, title (two lines at most) and a line of facts under it, a date at the end */
.map-document-sheet-row {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  min-height: 2.75rem;
  padding: 0.4rem 0;
  border-bottom: 1px solid var(--c2c-white-ter);
  color: var(--c2c-text);

  &:hover .map-document-sheet-row-title {
    color: var(--c2c-link-text);
  }
}

.map-document-sheet-row-icon {
  flex: none;
  width: 1.5rem;
  color: var(--c2c-secondary);
  font-size: 1.15rem;
  text-align: center;
}

.map-document-sheet-row-text {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;

  small {
    overflow: hidden;
    color: var(--c2c-grey-dark);
    font-size: 0.8rem;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.map-document-sheet-row-title {
  display: -webkit-box;
  overflow: hidden;
  font-size: 0.95rem;
  font-weight: 600;
  line-height: 1.3;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
}

.map-document-sheet-author {
  font-weight: 400;
}

.map-document-sheet-conditions :deep(br) {
  display: none;
}

.map-document-sheet-row-end {
  flex: none;
  color: var(--c2c-grey-dark);
  font-size: 0.85rem;
  white-space: nowrap;
}

.map-document-sheet-all {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.3rem;
  min-height: 2.5rem;
  font-size: 0.9rem;
  font-weight: 600;
}
</style>
