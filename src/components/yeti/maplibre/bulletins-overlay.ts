// The avalanche bulletins: the EAWS micro-regions of the c2c API (GeoJSON, polygons in degrees), the ones with no current
// rating in grey below, the rated ones over them in the colour of their danger (a `match` expression on the id of the
// region, as the ratings arrive), a diamond with the danger at the heart of each from zoom 11 (of OpenLayers), and the
// popup of a region on a click
import type { ExpressionSpecification, GeoJSONSource, Map as MapLibreMap, MapGeoJSONFeature } from 'maplibre-gl';
import { computed, h, render, watch } from 'vue';

import {
  currentIds,
  hiddenIds,
  idsByLevel,
  interiorPoint,
  isCurrent,
  type RatedRow,
  ratedRows,
} from './bulletin-regions-layout';
import { addSvgImage } from './icon-images';
import { overlayScope, type OverlayHost, type Translate, visibility, type YetiOverlay } from './overlay';
import BulletinPopup, { type BulletinPopupData } from './popups/BulletinPopup.vue';

import IconBra from '@/components/generics/icons/IconBra.vue';
import type { MapAnchors } from '@/components/map/map-extension';
import { useYetixStore } from '@/components/yeti/yetix';
import avalancheBulletins, {
  type AvalancheRegionProperties,
  type RegionRating,
} from '@/js/apis/avalanche-bulletin-service';
import { getRegionGeoJson } from '@/js/apis/avalanche-regions';
import { dangerColor } from '@/js/danger-colors';
import { useLanguageStore } from '@/stores/language';

const REGIONS = 'yeti-bulletins';
const DIAMONDS = 'yeti-bulletins-diamonds';
const NEUTRAL = `${REGIONS}-neutral`;
const NEUTRAL_LINE = `${REGIONS}-neutral-line`;
const RATED = `${REGIONS}-rated`;
const RATED_LINE = `${REGIONS}-rated-line`;
const NEUTRAL_COLOR = '153, 153, 153';
// the diamond at the heart of each rated region, from this zoom of OpenLayers on (as on the former ENSG zones)
export const ICON_MIN_ZOOM = 11;
const ICON_SIZE = 80;
export const ZOOM_OFFSET = 1;
// the same zoom for the layers that show with the diamonds, in the zoom of MapLibre (a hair under, for the zoom of a fit)
export const ICON_MIN_ZOOM_MAPLIBRE = ICON_MIN_ZOOM - ZOOM_OFFSET - 0.001;
const LEVELS = [0, 1, 2, 3, 4, 5];
// the ratings change with every bulletin (and end with it): fetched again once old, or when one of them is over
const RATINGS_MAX_AGE = 15 * 60 * 1000;
const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
const NONE: ExpressionSpecification = ['in', ['get', 'id'], ['literal', []]];

type Region = GeoJSON.Feature<GeoJSON.Geometry, AvalancheRegionProperties>;

// the diamond of IconBra (one source for the popup and the map), as the SVG of an image
export function diamondSvg(level: number): string {
  const container = document.createElement('div');
  render(h(IconBra, { level, size: ICON_SIZE }), container);
  const svg = container.innerHTML;
  render(null, container);
  return svg;
}

// the colour of the rated regions: by id, one branch for each danger level
export function ratedColor(byLevel: Map<number, string[]>): ExpressionSpecification | string {
  const fallback = dangerColor(0).replace('rgb(', 'rgba(').replace(')', ', 0.65)');
  if (!byLevel.size) return fallback;
  const branches = [...byLevel].flatMap(([level, ids]) => [
    ids,
    dangerColor(level).replace('rgb(', 'rgba(').replace(')', ', 0.65)'),
  ]);
  return ['match', ['get', 'id'], ...branches, fallback] as unknown as ExpressionSpecification;
}

const inIds = (ids: string[]): ExpressionSpecification => ['in', ['get', 'id'], ['literal', ids]];

export function bulletinsOverlay($gettext: Translate): YetiOverlay {
  const base = overlayScope();
  const Yetix = useYetixStore();

  return {
    add(map: MapLibreMap, anchors: MapAnchors, host: OverlayHost) {
      base.start(map, () => {
        base.addSource(map, REGIONS, { type: 'geojson', data: EMPTY });
        base.addSource(map, DIAMONDS, { type: 'geojson', data: EMPTY });
        const hidden = { visibility: 'none' } as const;
        base.addLayer(
          map,
          {
            id: NEUTRAL,
            type: 'fill',
            source: REGIONS,
            layout: hidden,
            paint: { 'fill-color': `rgba(${NEUTRAL_COLOR}, 0.45)` },
          },
          anchors.overlays
        );
        base.addLayer(
          map,
          {
            id: NEUTRAL_LINE,
            type: 'line',
            source: REGIONS,
            layout: hidden,
            paint: { 'line-color': `rgba(${NEUTRAL_COLOR}, 0.8)`, 'line-width': 1 },
          },
          anchors.overlays
        );
        base.addLayer(
          map,
          {
            id: RATED,
            type: 'fill',
            source: REGIONS,
            filter: NONE,
            layout: hidden,
            paint: { 'fill-color': ratedColor(new Map()) as string },
          },
          anchors.overlays
        );
        base.addLayer(
          map,
          {
            id: RATED_LINE,
            type: 'line',
            source: REGIONS,
            filter: NONE,
            layout: hidden,
            paint: { 'line-color': 'rgba(0, 0, 0, 0.7)', 'line-width': 1 },
          },
          anchors.overlays
        );
        base.addLayer(
          map,
          {
            id: DIAMONDS,
            type: 'symbol',
            source: DIAMONDS,
            minzoom: ICON_MIN_ZOOM_MAPLIBRE,
            layout: {
              ...hidden,
              'icon-image': ['concat', `${DIAMONDS}-`, ['to-string', ['get', 'level']]],
              'icon-allow-overlap': true,
              'icon-ignore-placement': true,
            },
          },
          anchors.points
        );
        const layerIds = [NEUTRAL, NEUTRAL_LINE, RATED, RATED_LINE, DIAMONDS];

        let removed = false;
        base.onRemove(() => (removed = true));

        // --- what the layer shows: each part loaded (and retried) on its own whenever the layer is shown
        let regions: Region[] = [];
        let ratings: RegionRating[] = [];
        // the region ids covered by a service (any coverage), for the MeteoMont rule; null while /services is not known
        // yet, or the endpoint is missing: a current rating is enough proof of coverage either way
        let covered: Set<string> | null = null;
        const points = new Map<string, GeoJSON.Position>();

        function refreshStyles() {
          const rows = ratedRows(ratings);
          const ids = [...rows.keys()];
          const hide = hiddenIds(
            regions.map((region) => region.properties.id),
            currentIds(ratings),
            covered
          );
          map.setFilter(NEUTRAL, ['!', ['any', inIds(ids), inIds(hide)]] as ExpressionSpecification);
          map.setFilter(NEUTRAL_LINE, ['!', ['any', inIds(ids), inIds(hide)]] as ExpressionSpecification);
          map.setFilter(RATED, inIds(ids));
          map.setFilter(RATED_LINE, inIds(ids));
          map.setPaintProperty(RATED, 'fill-color', ratedColor(idsByLevel(rows)));
          (map.getSource(DIAMONDS) as GeoJSONSource).setData({
            type: 'FeatureCollection',
            features: ids.flatMap((id) => {
              const coordinates = points.get(id);
              return coordinates
                ? [
                    {
                      type: 'Feature' as const,
                      properties: { id, level: rows.get(id)!.maxRating },
                      geometry: { type: 'Point' as const, coordinates },
                    },
                  ]
                : [];
            }),
          });
        }

        // the three requests are independent: one that fails (or finds nothing yet) leaves the layer as it is, without
        // the others, and is made again the next time the layer is shown (or a region clicked)
        let regionsLoaded = false;
        let regionsLoading = false;
        function loadRegions() {
          if (regionsLoaded || regionsLoading) return;
          regionsLoading = true;
          getRegionGeoJson(useLanguageStore().current)
            .then((features) => {
              // none: the endpoint is not deployed yet
              if (!features.length || removed) return;
              regions = features as Region[];
              points.clear();
              for (const region of regions) {
                const point = interiorPoint(region.geometry);
                if (point) points.set(region.properties.id, point);
              }
              (map.getSource(REGIONS) as GeoJSONSource).setData({ type: 'FeatureCollection', features: regions });
              regionsLoaded = true;
              refreshStyles();
            })
            .catch(() => undefined)
            .finally(() => (regionsLoading = false));
        }

        let ratingsLoadedAt = 0;
        let ratingsExpireAt = Infinity;
        let ratingsLoading = false;
        // the first rating to end: the styles drawn from the ids of the ratings must not keep a danger past its bulletin
        let expiryTimer: ReturnType<typeof setTimeout> | undefined;
        base.onRemove(() => clearTimeout(expiryTimer));
        function scheduleExpiry() {
          clearTimeout(expiryTimer);
          expiryTimer = undefined;
          if (!Number.isFinite(ratingsExpireAt)) return;
          // a delay over 2^31 ms would fire at once
          const delay = Math.min(Math.max(ratingsExpireAt - Date.now(), 0) + 1, 2 ** 31 - 1);
          expiryTimer = setTimeout(() => {
            expiryTimer = undefined;
            if (removed) return;
            // the colours and diamonds of the ended ratings go, whatever becomes of the request for the next ones
            refreshStyles();
            if (Yetix.showAvalancheBulletins) void loadRatings();
          }, delay);
        }
        // true once the ratings are fetched again (the popup of a region then reads them anew)
        function loadRatings(): Promise<boolean> {
          const now = Date.now();
          if (ratingsLoading || (ratingsLoadedAt && now - ratingsLoadedAt < RATINGS_MAX_AGE && now < ratingsExpireAt)) {
            return Promise.resolve(false);
          }
          ratingsLoading = true;
          return avalancheBulletins
            .getLatestRatings()
            .then((rows) => {
              if (removed) return false;
              ratings = rows;
              // none (the harvest has not run yet): not kept for the freshness window, asked again the next time
              ratingsLoadedAt = rows.length ? Date.now() : 0;
              // the first to end of those still current
              ratingsExpireAt = Math.min(
                Infinity,
                ...rows.filter((row) => isCurrent(row)).map((row) => Date.parse(row.validEnd ?? '') || Infinity)
              );
              refreshStyles();
              scheduleExpiry();
              return true;
            })
            .catch(() => false)
            .finally(() => (ratingsLoading = false));
        }

        let servicesLoading = false;
        function loadServices() {
          if (covered || servicesLoading) return;
          servicesLoading = true;
          avalancheBulletins
            .getServices()
            .then((services) => {
              // none (the endpoint is not deployed yet): asked again the next time
              if (!services.length || removed) return;
              covered = new Set(
                services.filter((service) => service.coverage !== 'none').flatMap((service) => service.regions)
              );
              refreshStyles();
            })
            .catch(() => undefined)
            .finally(() => (servicesLoading = false));
        }

        const load = () => {
          loadRegions();
          loadRatings();
          loadServices();
        };

        // the diamonds are images of the map, one for each danger level
        Promise.all(
          LEVELS.map((level) => addSvgImage(map, `${DIAMONDS}-${level}`, diamondSvg(level), ICON_SIZE))
        ).catch((error) => console.warn(error));

        // --- the button, and showing it (from the panel, or the "Visible on map" checkbox of the bulletin form)
        const selector = computed(() => ({
          title: $gettext('Avalanche bulletins'),
          checked: Yetix.showAvalancheBulletins,
          action: () => Yetix.setShowAvalancheBulletins(!Yetix.showAvalancheBulletins),
          image: 'avalanche.jpg',
        }));
        watch(selector, (value) => Yetix.addLayerToOverlaysLayersSelector({ ...value }, 0), {
          immediate: true,
          deep: true,
        });

        // the owner of the popup: hiding the overlay closes its card, not that of another overlay
        const owner = Symbol(REGIONS);
        // the region of the card, to show a refreshed rating only on the card of that region
        let selected: string | null = null;
        const close = () => {
          selected = null;
          if (host.popup.isOpen(owner)) host.popup.close(owner);
        };
        watch(
          () => Yetix.showAvalancheBulletins,
          (show) => {
            for (const id of layerIds) map.setLayoutProperty(id, 'visibility', visibility(show));
            if (show) load();
            else close();
          },
          { immediate: true }
        );

        // --- the popup of a region
        const country = (code: string | null | undefined) => {
          if (!code) return null;
          try {
            return new Intl.DisplayNames([useLanguageStore().current], { type: 'region' }).of(code) ?? code;
          } catch {
            return code;
          }
        };
        const ratingOf = (regionId: string): BulletinPopupData['rating'] => {
          const row: RatedRow | undefined = ratedRows(ratings).get(regionId);
          return row
            ? {
                level: row.maxRating,
                groupId: row.groupId ?? undefined,
                problems: row.problems ?? [],
                validEnd: row.validEnd ?? undefined,
              }
            : null;
        };
        const show = (lngLat: [number, number], data: BulletinPopupData) => {
          host.popup.open(
            lngLat,
            BulletinPopup,
            {
              data,
              'onOpen-bulletin': () => {
                Yetix.setSelectedBulletin({ regionId: data.regionId, name: data.name ?? data.regionId });
                close();
              },
            },
            owner
          );
          selected = data.regionId;
        };

        base.addHandler(host, {
          priority: 50,
          layers: [NEUTRAL, RATED],
          onClick(event, hits: MapGeoJSONFeature[]) {
            if (!Yetix.showAvalancheBulletins) return false;
            const hit = hits[0];
            const regionId = hit?.properties?.id as string | undefined;
            if (!hit || !regionId) {
              close();
              return false;
            }
            const lngLat: [number, number] = [event.lngLat.lng, event.lngLat.lat];
            const data: BulletinPopupData = {
              regionId,
              name: (hit.properties.name as string | undefined) ?? null,
              country: country(hit.properties.country as string | null | undefined),
              rating: ratingOf(regionId),
            };
            // a long session: the ratings may be over by now, asked again for the next click
            void loadRatings().then((refreshed) => {
              // the popup of the same region, still open (not closed, nor the one of another region or overlay since): shows
              // the new rating
              if (refreshed && selected === regionId && host.popup.isOpen(owner)) {
                show(lngLat, { ...data, rating: ratingOf(regionId) });
              }
            });
            show(lngLat, data);
            return true;
          },
        });
        base.onRemove(close);
      });
    },
    remove: () => base.stop(),
  };
}
