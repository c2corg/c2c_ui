<template>
  <div
    v-if="showBox"
    class="box no-print is-relative avalanche-box"
    @pointerenter="onPointerEnter"
    @pointerleave="onPointerLeave"
  >
    <div class="title">{{ title }}</div>
    <past-bulletin-banner
      v-if="isPast && current"
      :date="shownDay"
      :latest="latestBulletinUrl(current)"
      class="past-banner"
    />
    <!-- the day of the outing is the one of the page: shown only when the bulletin is for another one -->
    <p
      v-else-if="isOuting && bulletinsDay && bulletinsDay !== day"
      class="is-size-7 has-text-centered has-text-grey mb-2"
    >
      {{ shownDay }}
    </p>
    <template v-if="regions?.length">
      <template v-if="hasInfo">
        <div v-if="maxLevel > 0" class="icon-bra is-flex is-justify-content-center">
          <icon-bra :size="120" :level="maxLevel" />
        </div>
        <div class="has-text-centered">
          <span v-for="(region, index) in sortedRegions" :key="region.regionId">
            <component
              :is="officialUrl(region) ? 'a' : 'span'"
              :href="officialUrl(region)"
              :target="officialUrl(region) ? '_blank' : undefined"
              rel="noopener"
            >
              {{ regionLabel(region) }}
            </component>
            <template v-if="index + 1 < sortedRegions.length">&bull; </template>
          </span>
        </div>
        <p v-if="atElevation" class="is-size-7 has-text-centered has-text-grey" :title="elevationTitle">
          <fa-icon icon="mountain" class="mr-1" />{{ elevation }} m
        </p>

        <!-- the full bulletin, unfolded in the box: by this button (touch, keyboard), or by a long hover -->
        <button
          v-if="sortedRegions.length"
          type="button"
          class="button is-white is-small is-fullwidth bulletin-toggle"
          :aria-expanded="unfolded"
          :aria-controls="panelId"
          @click="onToggleClick"
        >
          <span v-translate>Avalanche bulletin</span>
          <fa-icon :icon="unfolded ? 'angle-up' : 'angle-down'" class="ml-1" />
        </button>
        <div v-if="unfolded && current" :id="panelId" class="bulletin-panel">
          <div v-if="sortedRegions.length > 1" class="tabs is-small is-centered mb-2">
            <ul>
              <li v-for="region of sortedRegions" :key="region.regionId" :class="{ 'is-active': region === current }">
                <a href="#" @click.prevent="activeRegionId = region.regionId">{{ regionLabel(region) }}</a>
              </li>
            </ul>
          </div>
          <bulletin-detail
            :selected="selected(current)"
            :bulletins="current.bulletins ?? null"
            :failed="current.failed"
            embedded
            :historical="isOuting"
            :compact="!$screen.isMobile"
            @more="fullBulletin?.show()"
          />
        </div>
      </template>
      <div v-else class="py-2">
        <p><span v-translate key="id2">No avalanche bulletin right now</span></p>
      </div>
      <!-- unfolded, the links follow the bulletin: no rule between them -->
      <hr v-if="!unfolded" />
      <div v-else-if="current && officialUrl(current)" class="box-link mt-3">
        <fa-icon icon="file-lines" fixed-width />
        <a :href="officialUrl(current)" target="_blank" rel="noopener">
          <span v-translate>Full bulletin</span> ({{ regionLabel(current) }})
        </a>
      </div>
    </template>
    <div v-if="showYeti" class="box-link">
      <icon-yeti fixed-width />
      <router-link :to="yetiUrl"><span v-translate>Use YETI to better analyze avalanche risk</span></router-link>
    </div>

    <!-- the whole bulletin, too wide for the column of the box on a large screen -->
    <modal-card v-if="current" ref="fullBulletin" class="avalanche-modal">
      <template #title>
        {{ regionLabel(current) }}
        <span v-if="isOuting" class="modal-day">· {{ shownDay }}</span>
      </template>
      <past-bulletin-banner v-if="isPast" :date="shownDay" :latest="latestBulletinUrl(current)" />
      <bulletin-detail
        :selected="selected(current)"
        :bulletins="current.bulletins ?? null"
        :failed="current.failed"
        embedded
        :historical="isOuting"
      />
      <!-- the same links as the box, in the header (no footer): none when there is none to show -->
      <template v-if="officialUrl(current) || showYeti" #actions>
        <a
          v-if="officialUrl(current)"
          :href="officialUrl(current)"
          target="_blank"
          rel="noopener"
          class="button is-small"
        >
          <fa-icon icon="file-lines" />
          <span class="ml-1" v-translate>Full bulletin</span>
        </a>
        <router-link v-if="showYeti" :to="yetiUrl" class="button is-small">
          <icon-yeti fixed-width />
          <span class="ml-1" v-translate>Open in YETI</span>
        </router-link>
      </template>
    </modal-card>
  </div>
</template>
<script lang="ts">
export interface AvalancheSummary {
  level: number;
  regions: string;
}
</script>
<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, useId, useTemplateRef, watch } from 'vue';

import PastBulletinBanner from './PastBulletinBanner.vue';

import IconBra from '@/components/generics/icons/IconBra.vue';
import ModalCard from '@/components/generics/modals/ModalCard.vue';
import { dangerAtElevation } from '@/components/yeti/avalanche-bulletin';
import type { DocumentGeometry, Region } from '@/components/yeti/bulletin-regions';
import type { SelectedBulletin } from '@/components/yeti/yetix-types';
import avalancheBulletins from '@/js/apis/avalanche-bulletin-service';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { mapPositions } from '@/js/geo/projection';
import { documentProperty } from '@/js/properties';

// the geometry libraries (turf, ~75 KB gzip) and the bulletin display are only loaded for the documents with
// avalanche information, not on every outing and route page
const BulletinDetail = defineAsyncComponent(() => import('@/components/yeti/BulletinDetail.vue'));

const props = defineProps({ ...documentProperty });
// the danger and its regions, once known: a page can sum them up away from the box
const emit = defineEmits<{ summary: [summary: AvalancheSummary] }>();

const { $dateUtils, $gettext, $language } = useGlobalProperties();

const isOuting = computed(() => props.document.type === 'o');
// the day of an outing (when it lasts several, the first): its bulletins, not the latest ones
const day = computed<string>(() => props.document.date_start as string);

const title = computed(() => {
  if (!isOuting.value) return $gettext('Avalanche risk');
  const { date_end } = props.document;
  return date_end && date_end !== day.value
    ? $gettext('Avalanche risk on the first day of the outing')
    : $gettext('Avalanche risk on the day of the outing');
});

const regions = ref<Region[] | null>(null);

// the danger is the one at the highest point of the route (of the outing, else of its routes), once its bulletin is
// there
const elevation = computed<number | undefined>(() => {
  if (props.document.elevation_max) return props.document.elevation_max;
  const routes = (isOuting.value ? props.document.associations?.routes : []) as { elevation_max?: number }[];
  return Math.max(0, ...routes.map((route) => route.elevation_max ?? 0)) || undefined;
});
const elevationTitle = computed(() =>
  isOuting.value
    ? $gettext('Danger at the highest point of the outing')
    : $gettext('Danger at the highest point of the route')
);
const regionBulletin = (region: Region) => region.bulletins?.[0];
// the name the bulletin gives, else the one of the region itself (the map's), the id when neither has one
const regionLabel = (region: Region) =>
  regionBulletin(region)?.regions.find((r) => r.regionID === region.regionId)?.name ?? region.name ?? region.regionId;
const dangerOf = (region: Region) => {
  const bulletin = regionBulletin(region);
  // the summary of the region is the one of today: not for the day of an outing
  const summary = isOuting.value ? undefined : (region.rating?.danger.max ?? undefined);
  return (bulletin && dangerAtElevation(bulletin.dangerRatings, elevation.value)) ?? summary ?? 0;
};
// the most dangerous first
const sortedRegions = computed(() => [...(regions.value ?? [])].sort((a, b) => dangerOf(b) - dangerOf(a)));
const maxLevel = computed(() => Math.max(0, ...sortedRegions.value.map(dangerOf)));
watch(
  () => ({ level: maxLevel.value, regions: sortedRegions.value.map(regionLabel).join(', ') }),
  (summary) => summary.level > 0 && emit('summary', summary)
);
const atElevation = computed(() => !!elevation.value && sortedRegions.value.some(regionBulletin));
// a danger, or a bulletin of the API (being fetched, failed or there) though the summary has no danger
const hasInfo = computed(
  () =>
    maxLevel.value > 0 ||
    sortedRegions.value.some((region) => region.bulletins !== undefined && (region.bulletins?.length ?? 1) > 0)
);
// an outing: a danger, or a bulletin of its day that is there (not one being loaded, nor failed)
const outingHasInfo = computed(
  () =>
    maxLevel.value > 0 ||
    sortedRegions.value.some((region) => Array.isArray(region.bulletins) && region.bulletins.length > 0)
);
// the day the bulletins are valid for, when the API gives it (the day of the outing, else)
const bulletinsDay = computed(() =>
  sortedRegions.value
    .flatMap((region) => region.bulletins ?? [])
    .map((bulletin) => bulletin.customData?.ALBINA?.mainDate)
    .find(Boolean)
);
const shownDay = computed(() =>
  $dateUtils.toLocalizedString(new Date(`${bulletinsDay.value ?? day.value}T12:00:00`), '@1')
);
// the time, for a page that stays open past midnight
const now = ref(Date.now());
const tick = () => (now.value = Date.now());
let clock: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  if (!isOuting.value) return;
  clock = setInterval(tick, 60_000);
  // the timers of a hidden page are slowed down
  document.addEventListener('visibilitychange', tick);
});
onBeforeUnmount(() => {
  clearInterval(clock);
  document.removeEventListener('visibilitychange', tick);
});
// from the day after: the bulletin of an outing of today is not flagged, even once it ends (at 18:00)
const isPast = computed(
  () =>
    isOuting.value &&
    (bulletinsDay.value ?? day.value) < $dateUtils.toLocalizedString(new Date(now.value), 'YYYY-MM-DD')
);

const activeRegionId = ref<string | null>(null);
const current = computed(
  () => sortedRegions.value.find((region) => region.regionId === activeRegionId.value) ?? sortedRegions.value[0]
);
const selected = (region: Region): SelectedBulletin => ({ regionId: region.regionId, name: regionLabel(region) });

// the PDF of Météo-France, else the official website of the service (from the bulletin itself: not fetched yet, no
// link until it is)
function officialUrl(region: Region) {
  // the PDF and the pages of the services are the latest bulletins: not the one of the day of an outing
  if (isOuting.value) return undefined;
  if (region.regionId.startsWith('FR-')) return avalancheBulletins.pdfUrl(region.regionId);
  return regionBulletin(region)?.source?.provider?.website;
}

// YETI shows the latest bulletin: not the one of the day of an outing
const showYeti = computed(() => !isOuting.value);

// YETI on the route, its bulletin tab on the most dangerous region
const yetiUrl = computed(() => ({
  name: 'yeti',
  params: { document_id: props.document.document_id },
  query: sortedRegions.value.length ? { bulletin: sortedRegions.value[0].regionId } : {},
}));

// around the outing (or its routes), in metres of EPSG:3857
const VIEW_MARGIN = 2000;
const outingBbox = computed(() => {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const geometry of geometries()) {
    const geom = geometry?.geom_detail ?? geometry?.geom;
    if (!geom) continue;
    mapPositions(JSON.parse(geom).coordinates, (position) => {
      xs.push(position[0]);
      ys.push(position[1]);
      return position;
    });
  }
  if (!xs.length) return undefined;
  const min = (values: number[]) => values.reduce((a, b) => Math.min(a, b)) - VIEW_MARGIN;
  const max = (values: number[]) => values.reduce((a, b) => Math.max(a, b)) + VIEW_MARGIN;
  return [min(xs), min(ys), max(xs), max(ys)].map(Math.round).join(',');
});

// the latest bulletin of a region in YETI, for a past outing. The place is given by its view, not by a route: YETI
// would import it over the route the reader prepares there
const latestBulletinUrl = (region: Region) => ({
  name: 'yeti',
  query: { bulletin: region.regionId, bbox: outingBbox.value },
});

const showAvalancheInfo = computed(() => {
  if (props.document?.type !== 'r' && !(props.document?.type === 'o' && props.document.date_start)) {
    return false;
  }

  const activities = ['skitouring', 'snow_ice_mixed', 'ice_climbing', 'snowshoeing'];

  return props.document.activities?.some((activity: string) => activities.includes(activity));
});

// --- an outing: the box waits for the bulletins of its day (none fetched yet, or loading: nothing shown), then shows
// them; no bulletin stored for the day (before the harvest began, or with the harvest off) or a failed fetch: nothing
// ---

// fetched (an array, even empty) or failed
const settled = (region: Region) => Array.isArray(region.bulletins) || region.failed;
const outingSettled = computed(() => regions.value !== null && sortedRegions.value.every((region) => settled(region)));
const showBox = computed(() => {
  if (!showAvalancheInfo.value) return false;
  if (!isOuting.value) return true;
  return outingSettled.value && outingHasInfo.value;
});

// --- unfolding: a long hover (cancelled when the pointer leaves before), folded a moment after it leaves; a click
// pins it open, a second one folds it ---

const HOVER_DELAY = 600;
const LEAVE_DELAY = 400;
const panelId = useId();
const fullBulletin = useTemplateRef<InstanceType<typeof ModalCard>>('fullBulletin');
const pinned = ref(false);
const hovered = ref(false);
const unfolded = computed(() => pinned.value || hovered.value);
watch(unfolded, (open) => open && fetchBulletins());
let hoverTimer: ReturnType<typeof setTimeout> | undefined;

function onPointerEnter(event: PointerEvent) {
  clearTimeout(hoverTimer);
  // touch has no hover: the button
  if (event.pointerType !== 'mouse' || !sortedRegions.value.length) return;
  if (!hovered.value) hoverTimer = setTimeout(() => (hovered.value = true), HOVER_DELAY);
}

function onPointerLeave() {
  clearTimeout(hoverTimer);
  if (hovered.value) hoverTimer = setTimeout(() => (hovered.value = false), LEAVE_DELAY);
}

function onToggleClick() {
  clearTimeout(hoverTimer);
  // unfolded by the hover: the click keeps it open
  pinned.value = hovered.value && !pinned.value ? true : !pinned.value;
  hovered.value = false;
}

// --- the bulletins, fetched in the background once the regions are known: there when the box unfolds ---

const aborter = new AbortController();
onBeforeUnmount(() => {
  aborter.abort();
  clearTimeout(hoverTimer);
});

function whenIdle(callback: () => void) {
  if ('requestIdleCallback' in window) window.requestIdleCallback(callback, { timeout: 2000 });
  else setTimeout(callback, 200);
}

// once: when the browser is idle, or earlier when the box is opened before
let fetchStarted = false;
function fetchBulletins() {
  if (fetchStarted) return;
  fetchStarted = true;
  for (const region of regions.value ?? []) {
    region.bulletins = null;
    avalancheBulletins
      .getBulletins(region.regionId, isOuting.value ? day.value : 'latest', $language.current, aborter.signal)
      .then((bulletins) => (region.bulletins = bulletins))
      .catch(() => {
        if (!aborter.signal.aborted) region.failed = true;
      });
  }
}

// the geometry of the document, else (an outing with none) the ones of its routes
function geometries(): DocumentGeometry[] {
  const { geometry, associations } = props.document;
  if (geometry?.geom || geometry?.geom_detail || !isOuting.value) return [geometry];
  return (associations?.routes ?? []).map((route: { geometry?: DocumentGeometry }) => route.geometry);
}

onMounted(async () => {
  if (!showAvalancheInfo.value) return;
  const { findBulletinRegions } = await import('@/components/yeti/bulletin-regions');
  let found: Awaited<ReturnType<typeof findBulletinRegions>>;
  try {
    found = await findBulletinRegions(geometries());
  } catch (error) {
    console.error(error);
    return;
  }
  regions.value = found;
  if (regions.value.length) whenIdle(fetchBulletins);
});
</script>
<style scoped>
@import '@/assets/css/media.css';

.icon-bra {
  margin: -35px 0 -25px 0;
}

/* the pictogram has a blank margin of its own */
.past-banner + .icon-bra {
  margin-top: -10px;
}

.modal-day {
  font-size: 0.8em;
  color: var(--app-text-muted);
}

.bulletin-toggle {
  margin-top: 0.5rem;
}

.bulletin-panel {
  margin-top: 0.5rem;
}

/* wider than the 640 px of Bulma on a desktop, for the problems side by side; the full width of a phone */
@media screen and (--c2c-min-tablet) {
  .avalanche-modal :deep(.modal-card) {
    width: min(760px, calc(100% - 40px));
  }
}

/* the official bulletin and YETI: the two ways further, alike */
.box-link {
  font-size: 1.05rem;
}

.box-link + .box-link {
  margin-top: 0.25rem;
}
</style>
