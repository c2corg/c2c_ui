<template>
  <div ref="overlayElement" class="bulletins-overlay" v-show="overlayData">
    <button class="delete is-small button-close" :aria-label="$gettext('Close')" @click="closeOverlay"></button>
    <template v-if="overlayData">
      <p class="title is-6 mb-1">{{ overlayData.name ?? overlayData.regionId }}</p>
      <p v-if="overlayData.country" class="is-size-7 has-text-centered country-name mb-2">{{ overlayData.country }}</p>

      <div v-if="overlayData.rating" class="has-text-centered">
        <!-- the level is drawn as a path, not text: named for assistive technology -->
        <icon-bra
          :size="70"
          :level="overlayData.rating.level"
          role="img"
          :aria-label="$gettext('Danger level %{level}', { level: overlayData.rating.level })"
        />
        <p v-if="overlayData.rating.validEnd" class="is-size-7">
          <strong v-translate>Validity date:</strong> {{ formatDate(overlayData.rating.validEnd) }}
        </p>
        <p v-if="overlayData.rating.groupId" class="is-size-7 has-text-grey" v-translate>
          Shares this bulletin with neighbouring regions
        </p>
        <ul v-if="overlayData.rating.problems.length" class="problems is-flex is-justify-content-center mt-1 mb-2">
          <li v-for="problem of overlayData.rating.problems" :key="problem">
            <problem-icon :type="problem" :size="36" :title="problemLabel($gettext, problem)" />
          </li>
        </ul>
      </div>
      <p v-else class="is-size-7 has-text-centered py-3" v-translate>No avalanche bulletin right now</p>

      <div class="has-text-centered pb-2">
        <button class="button is-primary is-small" @click="openBulletin">
          <span v-translate>Bulletin details</span>
        </button>
      </div>
    </template>
  </div>
</template>
<script setup lang="ts">
import type Feature from 'ol/Feature';
import type { FeatureLike } from 'ol/Feature';
import type MapBrowserEvent from 'ol/MapBrowserEvent';
import type Geometry from 'ol/geom/Geometry';
import type MultiPolygon from 'ol/geom/MultiPolygon';
import type Point from 'ol/geom/Point';
import type Polygon from 'ol/geom/Polygon';
import type Style from 'ol/style/Style';
import { computed, h, nextTick, onBeforeUnmount, onMounted, ref, render, useTemplateRef, watch } from 'vue';

import { useLayer } from './layer';

import IconBra from '@/components/generics/icons/IconBra.vue';
import ProblemIcon from '@/components/generics/icons/ProblemIcon.vue';
import { problemLabel } from '@/components/yeti/avalanche-bulletin';
import { useYetixStore } from '@/components/yeti/yetix';
import yetixEvents from '@/components/yeti/yetix-events';
import avalancheBulletins, { type RegionRating } from '@/js/apis/avalanche-bulletin-service';
import { getRegionFeatures } from '@/js/apis/avalanche-regions';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { dangerColor } from '@/js/danger-colors';
import ol from '@/js/libs/ol';

const Yetix = useYetixStore();

const NEUTRAL_COLOR = '153, 153, 153';
// a region whose service is read (CAAML or a pyAvaCore rating), but kept as an overlay by MeteoMont over AINEVA
// regions it shares with: hidden unless it is itself covered (a current rating, or /services says so)
const HIDDEN_PREFIX = 'IT-MeteoMont-';

type Overlay = {
  regionId: string;
  name: string | null;
  country: string | null;
  rating: { level: number; groupId?: string; problems: string[]; validEnd?: string } | null;
};

const emit = defineEmits(['layer']);

const { $dateUtils, $gettext, $language } = useGlobalProperties();
const { map } = useLayer();

const overlayElement = useTemplateRef<HTMLElement>('overlayElement');
const overlayData = ref<Overlay | null>(null);
const overlay = new ol.Overlay({
  positioning: 'top-center',
  offset: [0, 0],
  className: 'bulletins-overlay-container',
});

const showAvalancheBulletins = computed(() => Yetix.showAvalancheBulletins as boolean);

// what the layer shows, each part loaded (and retried) on its own whenever the layer is shown: plain variables (not
// reactive refs), read by the OpenLayers style functions below, which must stay out of Vue's reactivity (see layer.ts)
let ratingsById = new Map<string, RegionRating>();
// the region ids covered by a service (any coverage), for the MeteoMont rule; null while /services is not known yet,
// or the endpoint is missing: a current rating is enough proof of coverage either way, so this only matters for a
// MeteoMont region covered (coverage: 'rating') but with nothing to rate right now
let coveredIds: Set<string> | null = null;

function countryLabel(code: string | null | undefined): string | null {
  if (!code) {
    return null;
  }
  try {
    return new Intl.DisplayNames([$language.current], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

// a rating is current until the end of the bulletin it comes from: the layer may stay open past it
function isCurrent(rating: RegionRating): boolean {
  return !rating.validEnd || Date.parse(rating.validEnd) > Date.now();
}

// a current row of the ratings: the region has a bulletin, whatever its danger (a row with no `maxRating` is a region
// the service covers with no distinct rating: covered, but not coloured)
function currentRow(id: string): RegionRating | undefined {
  const row = ratingsById.get(id);
  return row && isCurrent(row) ? row : undefined;
}

type RatedRow = RegionRating & { maxRating: number };
// a current row with a danger: what the rated style and the popup show
function ratedRow(id: string): RatedRow | undefined {
  const row = currentRow(id);
  return typeof row?.maxRating === 'number' ? (row as RatedRow) : undefined;
}

function isHidden(id: string): boolean {
  return id.startsWith(HIDDEN_PREFIX) && !currentRow(id) && !coveredIds?.has(id);
}

// not a hidden MeteoMont overlay: a feature neither style below draws. The c2c API already filters the regions it
// serves by day (default today), so there is no date check here (unlike the dropped pmtiles reader).
function isDrawable(feature: FeatureLike): boolean {
  const id = feature.get('id') as string | undefined;
  return !!id && !isHidden(id);
}

const neutralFill = new ol.style.Fill({ color: `rgba(${NEUTRAL_COLOR}, 0.45)` });
const neutralStroke = new ol.style.Stroke({ color: `rgba(${NEUTRAL_COLOR}, 0.8)`, width: 1 });
const neutralStyle = new ol.style.Style({ fill: neutralFill, stroke: neutralStroke });
// the fill of a danger colour, at the opacity of the polygons (the diamond icons stay opaque)
const ratedFillColor = (level?: number) => dangerColor(level).replace('rgb(', 'rgba(').replace(')', ', 0.65)');
const ratedStroke = new ol.style.Stroke({ color: 'rgba(0, 0, 0, 0.7)', width: 1 });
const ratedStyles = new Map<number, Style>();

function ratedStyle(level?: number): Style {
  const key = level ?? 0;
  let style = ratedStyles.get(key);
  if (!style) {
    style = new ol.style.Style({ fill: new ol.style.Fill({ color: ratedFillColor(key) }), stroke: ratedStroke });
    ratedStyles.set(key, style);
  }
  return style;
}

// drawn first (below): the regions with no current rating (not harvested, or genuinely nothing to report)
function neutralStyleFn(feature: FeatureLike): Style | undefined {
  if (!isDrawable(feature) || ratedRow(feature.get('id') as string)) {
    return undefined;
  }
  return neutralStyle;
}

// drawn on top: the regions with a current rating, coloured by it (the Yeti legend's colours)
function ratedStyleFn(feature: FeatureLike): Style | undefined {
  if (!isDrawable(feature)) {
    return undefined;
  }
  const rating = ratedRow(feature.get('id') as string);
  return rating ? ratedStyle(rating.maxRating) : undefined;
}

// the danger diamond at the heart of each rated region, from this zoom on (as on the former ENSG zones)
const ICON_MIN_ZOOM = 11;
const ICON_SIZE = 80;
const iconStyles = new Map<number, Style>();
const iconPointKey = 'iconPoint';

// the diamond of IconBra (one source for the popup and the map), as an image
function iconSrc(level: number): string {
  const container = document.createElement('div');
  render(h(IconBra, { level, size: ICON_SIZE }), container);
  const svg = container.innerHTML;
  render(null, container);
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

/**
 * A point inside the region (the interior point of its largest polygon), where its diamond is drawn: the centroid may
 * fall outside a region that is not convex.
 */
function iconPoint(geometry: Geometry | undefined): Point | undefined {
  if (!geometry) {
    return undefined;
  }
  const type = geometry.getType();
  if (type === 'Polygon') {
    return (geometry as Polygon).getInteriorPoint();
  }
  if (type === 'MultiPolygon') {
    const polygons = (geometry as MultiPolygon).getPolygons();
    const largest = polygons.reduce((a, b) => (b.getArea() > a.getArea() ? b : a), polygons[0]);
    return largest?.getInteriorPoint();
  }
  return undefined;
}

function iconStyle(level?: number): Style {
  const key = level ?? 0;
  let style = iconStyles.get(key);
  if (!style) {
    style = new ol.style.Style({
      image: new ol.style.Icon({ src: iconSrc(key), width: ICON_SIZE, height: ICON_SIZE }),
      // computed once per region (the geometry is not drawn again at every frame)
      geometry: (feature) => {
        let point = feature.get(iconPointKey) as Point | undefined;
        if (!point) {
          point = iconPoint(feature.getGeometry() as Geometry | undefined);
          (feature as Feature).set(iconPointKey, point, true);
        }
        return point;
      },
    });
    iconStyles.set(key, style);
  }
  return style;
}

// on top of the polygons: one diamond per rated region (none for a region with no current rating)
function iconStyleFn(feature: FeatureLike): Style | undefined {
  if (!isDrawable(feature)) {
    return undefined;
  }
  const rating = ratedRow(feature.get('id') as string);
  return rating ? iconStyle(rating.maxRating) : undefined;
}

const LAYER_NAME = 'avalancheBulletinsLayer';
const source = new ol.source.Vector();
const neutralLayer = new ol.layer.Vector({ source, style: neutralStyleFn, declutter: false });
const ratedLayer = new ol.layer.Vector({ source, style: ratedStyleFn, declutter: false });
// minZoom is exclusive: the diamonds show from ICON_MIN_ZOOM
const iconLayer = new ol.layer.Vector({ source, style: iconStyleFn, declutter: false, minZoom: ICON_MIN_ZOOM - 0.001 });
const layerGroup = new ol.layer.Group({ layers: [neutralLayer, ratedLayer, iconLayer] });
[layerGroup, neutralLayer, ratedLayer, iconLayer].forEach((olLayer) => olLayer.set('name', LAYER_NAME));

function refreshStyles() {
  neutralLayer.changed();
  ratedLayer.changed();
  iconLayer.changed();
}

// the three requests are independent: one that fails (or finds nothing yet) leaves the layer as it is, without
// the others, and is made again the next time the layer is shown (or a region clicked)
let regionsLoaded = false;
let regionsLoading = false;
function loadRegions() {
  if (regionsLoaded || regionsLoading) {
    return;
  }
  regionsLoading = true;
  getRegionFeatures()
    .then((features) => {
      // none: the endpoint is not deployed yet
      if (features.length) {
        source.addFeatures(features);
        regionsLoaded = true;
        refreshStyles();
      }
    })
    .catch(() => undefined)
    .finally(() => {
      regionsLoading = false;
    });
}

// the ratings change with every bulletin (and end with it): fetched again once old, or when one of them is over
const RATINGS_MAX_AGE = 15 * 60 * 1000;
let ratingsLoadedAt = 0;
let ratingsExpireAt = Infinity;
let ratingsLoading = false;
// true once the ratings are fetched again (the popup of a region then reads them anew)
function loadRatings(): Promise<boolean> {
  const now = Date.now();
  if (ratingsLoading || (ratingsLoadedAt && now - ratingsLoadedAt < RATINGS_MAX_AGE && now < ratingsExpireAt)) {
    return Promise.resolve(false);
  }
  ratingsLoading = true;
  return avalancheBulletins
    .getLatestRatings()
    .then((ratings) => {
      ratingsById = new Map(ratings.map((rating) => [rating.regionId, rating]));
      // none (the harvest has not run yet): not kept for the freshness window, asked again the next time
      ratingsLoadedAt = ratings.length ? Date.now() : 0;
      // the first to end of those still current (one already over, if the API kept it, is not worth asking again for)
      ratingsExpireAt = Math.min(
        Infinity,
        ...ratings.filter(isCurrent).map((rating) => Date.parse(rating.validEnd ?? '') || Infinity)
      );
      refreshStyles();
      return true;
    })
    .catch(() => false)
    .finally(() => {
      ratingsLoading = false;
    });
}

let servicesLoading = false;
function loadServices() {
  if (coveredIds || servicesLoading) {
    return;
  }
  servicesLoading = true;
  avalancheBulletins
    .getServices()
    .then((services) => {
      // none (the endpoint is not deployed yet): asked again the next time
      if (!services.length) {
        return;
      }
      coveredIds = new Set(
        services.filter((service) => service.coverage !== 'none').flatMap((service) => service.regions)
      );
      refreshStyles();
    })
    .catch(() => undefined)
    .finally(() => {
      servicesLoading = false;
    });
}

function load() {
  loadRegions();
  loadRatings();
  loadServices();
}

function formatDate(date: string) {
  return $dateUtils.toLocalizedString(new Date(date), 'DD/MM/YYYY HH:mm');
}

const layerSelector = computed(() => ({
  title: $gettext('Avalanche bulletins'),
  checked: showAvalancheBulletins.value,
  action: onShowAvalancheBulletins,
  image: 'avalanche.jpg',
}));

function getLayer() {
  return layerGroup;
}

function onShowAvalancheBulletins() {
  Yetix.setShowAvalancheBulletins(!showAvalancheBulletins.value);
}

function overlayRating(regionId: string): Overlay['rating'] {
  const rating = ratedRow(regionId);
  return rating
    ? {
        level: rating.maxRating,
        groupId: rating.groupId ?? undefined,
        problems: rating.problems ?? [],
        validEnd: rating.validEnd ?? undefined,
      }
    : null;
}

function onMapClick(evt: MapBrowserEvent<PointerEvent>, feature: FeatureLike) {
  const regionId = feature.get('id') as string | undefined;
  if (!regionId) {
    return;
  }
  // a long session: the ratings may be over by now, asked again for the next click
  loadRatings().then((refreshed) => {
    // the popup of the same region, still open: shows the new rating
    if (refreshed && overlayData.value?.regionId === regionId) {
      overlayData.value = { ...overlayData.value, rating: overlayRating(regionId) };
    }
  });
  overlayData.value = {
    regionId,
    name: (feature.get('name') as string | undefined) ?? null,
    country: countryLabel(feature.get('country') as string | null | undefined),
    rating: overlayRating(regionId),
  };
  nextTick(() => overlay.setPosition(evt.coordinate));
}

function onMapLooseClick() {
  closeOverlay();
}

function closeOverlay() {
  overlayData.value = null;
  overlay.setPosition(undefined);
}

function openBulletin() {
  if (!overlayData.value) {
    return;
  }
  Yetix.setSelectedBulletin({
    regionId: overlayData.value.regionId,
    name: overlayData.value.name ?? overlayData.value.regionId,
  });
  closeOverlay();
}

onMounted(() => {
  overlay.setElement(overlayElement.value!);
  map.value.addOverlay(overlay);
  overlayElement.value!.addEventListener('pointermove', (evt) => {
    evt.stopImmediatePropagation();
    yetixEvents.emit('map-pointermove', evt);
  });

  map.value.addLayer(layerGroup);
  layerGroup.setVisible(showAvalancheBulletins.value);
  if (showAvalancheBulletins.value) {
    load();
  }

  // shown from the layer selector above, or the "Visible on map" checkbox of SubPanelBra
  watch(showAvalancheBulletins, (visible) => {
    layerGroup.setVisible(visible);
    if (visible) {
      load();
    } else {
      closeOverlay();
    }
  });

  emit('layer', layerSelector.value);
});

onBeforeUnmount(() => {
  map.value.removeOverlay(overlay);
});

defineExpose({ getLayer, onMapClick, onMapLooseClick });
</script>

<style scoped>
.bulletins-overlay {
  width: 260px;
  max-width: 100%;
  background: var(--app-surface);
  color: var(--c2c-text);
  border-radius: 4px;
  box-shadow:
    0 0 3px rgba(4%, 4%, 4%, 0.5),
    0 3px 8px rgba(4%, 4%, 4%, 0.5);
  overflow: hidden;
  padding: 2rem 0.75rem 0;
  position: relative;
}
.country-name {
  opacity: 0.75;
}
.problems {
  gap: 0.5rem;
  flex-wrap: wrap;
}
.button-close {
  position: absolute;
  top: 4px;
  right: 4px;
}
</style>
