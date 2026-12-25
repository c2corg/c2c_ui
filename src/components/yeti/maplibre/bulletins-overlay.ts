// The avalanche bulletins: the EAWS micro-regions of the c2c API (GeoJSON, polygons in degrees), the ones with no current
// rating in grey below, the rated ones over them in the colour of their danger (a `match` expression on the id of the
// region, as the ratings arrive), a diamond with the danger at the heart of each from zoom 11 (of OpenLayers), and the
// card of a region on a click (on its diamond only, once the colour is gone), or its bulletin at once on Yeti. On the
// maps that offer it (the `snow-overlays` of C2cMap): Yeti adds it, the other maps load it when they first offer it
import type {
  ExpressionSpecification,
  GeoJSONSource,
  Map as MapLibreMap,
  MapGeoJSONFeature,
  MapMouseEvent,
} from 'maplibre-gl';
import { computed, watch } from 'vue';

import {
  currentIds,
  hiddenIds,
  idsByLevel,
  interiorPoint,
  isCurrent,
  viewportBox,
  visiblePoint,
  type RatedRow,
  ratedRows,
} from './bulletin-regions-layout';
import { diamondSvg, ICON_SIZE } from './diamond-icon';
import { addSvgImage } from './icon-images';
import { overlayScope, type OverlayHost, type Translate, visibility, type YetiOverlay } from './overlay';
import BulletinSheet, { type BulletinSheetData } from './sheets/BulletinSheet.vue';

import { OVER_NAMES, type MapAnchors } from '@/components/map/map-extension';
import { useYetixStore } from '@/components/yeti/yetix';
import avalancheBulletins, {
  type AvalancheDangerDay,
  type AvalancheRegionProperties,
} from '@/js/apis/avalanche-bulletin-service';
import { getRegionGeoJson } from '@/js/apis/avalanche-regions';
import { dangerColor } from '@/js/danger-colors';
import { useLanguageStore } from '@/stores/language';

const REGIONS = 'yeti-bulletins';
const DIAMONDS = 'yeti-bulletins-diamonds';
const NEUTRAL = `${REGIONS}-neutral`;
const NEUTRAL_LINE = `${REGIONS}-neutral-line`;
const RATED = `${REGIONS}-rated`;
const RATED_BAND = `${REGIONS}-rated-band`;
const RATED_LINE = `${REGIONS}-rated-line`;
const NEUTRAL_COLOR = '153, 153, 153';
// the diamond at the heart of each rated region shows from this zoom of OpenLayers on, the winter routes (see
// ICON_MIN_ZOOM) from a later one
const DIAMOND_MIN_ZOOM = 8;
// from this zoom (OpenLayers) the colour is gone, only the borders stay (thicker), and each diamond follows the part of
// its region in view
const BORDER_ZOOM = 10;
// what is drawn of the image of a diamond (IconBra), in pixels from its centre: the diamond, and from level 2 the weather
// on its right, wider with the danger. The rest of the image is empty, but MapLibre finds the whole of it under the pointer
const DIAMOND_RADIUS = 20.5;
const WEATHER_TOP = -17;
const WEATHER_RIGHT = [0, 0, 19, 29, 37, 37];
const onDiamond = (x: number, y: number, level: number) =>
  Math.abs(x) + Math.abs(y) <= DIAMOND_RADIUS ||
  (x >= 0 && x <= (WEATHER_RIGHT[level] ?? 0) && y >= WEATHER_TOP && y <= 0);
// the colour of the regions fades out between these zooms (OpenLayers)
const FADE_START_ZOOM = 8;
// the inner band along the borders (the halo of the former map) shows up to this zoom (OpenLayers)
const BAND_MAX_ZOOM = 13;
export const ICON_MIN_ZOOM = 11;
export const ZOOM_OFFSET = 1;
// the same zoom for the layers that show with the diamonds, in the zoom of MapLibre (a hair under, for the zoom of a fit)
export const ICON_MIN_ZOOM_MAPLIBRE = ICON_MIN_ZOOM - ZOOM_OFFSET - 0.001;
const DIAMOND_MIN_ZOOM_MAPLIBRE = DIAMOND_MIN_ZOOM - ZOOM_OFFSET;
const BORDER_ZOOM_MAPLIBRE = BORDER_ZOOM - ZOOM_OFFSET;
const ml = (zoom: number) => zoom - ZOOM_OFFSET;
// the opacity of a fill: full up to the start of the fade, none from the border zoom on
const fade = (opacity: number): ExpressionSpecification => [
  'interpolate',
  ['linear'],
  ['zoom'],
  ml(FADE_START_ZOOM),
  opacity,
  BORDER_ZOOM_MAPLIBRE,
  0,
];
// the width of the borders: doubled once the colour is gone
const BORDER_WIDTH: ExpressionSpecification = ['step', ['zoom'], 1, BORDER_ZOOM_MAPLIBRE + 0.001, 2];
// the inner band: wide while the colour fades, narrow after it. Inside the region only (its line is moved inwards by half
// its width): centred on the border, the band of the region drawn last would cover the one of its neighbour
const bandWidth = (factor: number): ExpressionSpecification => [
  'interpolate',
  ['linear'],
  ['zoom'],
  ml(FADE_START_ZOOM),
  3 * factor,
  BORDER_ZOOM_MAPLIBRE,
  6 * factor,
  BORDER_ZOOM_MAPLIBRE + 1,
  3 * factor,
];
const BAND_WIDTH = bandWidth(1);
// positive: towards the inside of a polygon
const BAND_OFFSET = bandWidth(0.5);
const LEVELS = [0, 1, 2, 3, 4, 5];
// the ratings change with every bulletin (and end with it): fetched again once old, or when one of them is over
const RATINGS_MAX_AGE = 15 * 60 * 1000;
const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
const NONE: ExpressionSpecification = ['in', ['get', 'id'], ['literal', []]];

type Region = GeoJSON.Feature<GeoJSON.Geometry, AvalancheRegionProperties>;

// the colour of the rated regions: by id, one branch for each danger level
export function ratedColor(byLevel: Map<number, string[]>): ExpressionSpecification | string {
  const fallback = dangerColor(0);
  if (!byLevel.size) return fallback;
  const branches = [...byLevel].flatMap(([level, ids]) => [ids, dangerColor(level)]);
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
            paint: { 'fill-color': `rgb(${NEUTRAL_COLOR})`, 'fill-opacity': fade(0.45) },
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
            paint: { 'line-color': `rgba(${NEUTRAL_COLOR}, 0.8)`, 'line-width': BORDER_WIDTH },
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
            paint: { 'fill-color': ratedColor(new Map()) as string, 'fill-opacity': fade(0.9) },
          },
          anchors.overlays
        );
        base.addLayer(
          map,
          {
            id: RATED_BAND,
            type: 'line',
            source: REGIONS,
            filter: NONE,
            maxzoom: ml(BAND_MAX_ZOOM),
            layout: hidden,
            paint: {
              'line-color': ratedColor(new Map()) as string,
              'line-opacity': 0.75,
              'line-width': BAND_WIDTH,
              'line-offset': BAND_OFFSET,
            },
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
            paint: { 'line-color': 'rgba(0, 0, 0, 0.85)', 'line-width': BORDER_WIDTH },
          },
          anchors.overlays
        );
        base.addLayer(
          map,
          {
            id: DIAMONDS,
            type: 'symbol',
            // the danger ratings are not to be hidden by the names of the map
            metadata: { [OVER_NAMES]: true },
            source: DIAMONDS,
            minzoom: DIAMOND_MIN_ZOOM_MAPLIBRE,
            layout: {
              ...hidden,
              'icon-image': ['concat', `${DIAMONDS}-`, ['to-string', ['get', 'level']]],
              // from nothing at the minimum zoom to full size a zoom further
              'icon-size': [
                'interpolate',
                ['linear'],
                ['zoom'],
                DIAMOND_MIN_ZOOM_MAPLIBRE,
                0,
                DIAMOND_MIN_ZOOM_MAPLIBRE + 1,
                1,
              ],
              'icon-allow-overlap': true,
              'icon-ignore-placement': true,
            },
          },
          anchors.points
        );
        const layerIds = [NEUTRAL, NEUTRAL_LINE, RATED, RATED_BAND, RATED_LINE, DIAMONDS];

        let removed = false;
        base.onRemove(() => (removed = true));
        // switched on (the store, shared by the maps) and offered by this one
        const shown = () => Yetix.showAvalancheBulletins && host.snowOverlays();

        // --- what the layer shows: each part loaded (and retried) on its own whenever the layer is shown
        let regions: Region[] = [];
        let ratings: AvalancheDangerDay[] = [];
        // the region ids covered by a service (any coverage), for the MeteoMont rule; null while the regions of the API
        // are not known yet: a current rating is enough proof of coverage either way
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
          map.setFilter(RATED_BAND, inIds(ids));
          map.setFilter(RATED_LINE, inIds(ids));
          const color = ratedColor(idsByLevel(rows));
          map.setPaintProperty(RATED, 'fill-color', color);
          map.setPaintProperty(RATED_BAND, 'line-color', color);
          updateDiamonds();
        }

        // the diamonds: at the heart of each region, or of the part of it in view once the colour is gone
        function updateDiamonds() {
          const rows = ratedRows(ratings);
          const ids = [...rows.keys()];
          const bounds = map.getBounds();
          const view =
            map.getZoom() >= BORDER_ZOOM_MAPLIBRE
              ? viewportBox([bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()])
              : null;
          const inView = new Map<string, GeoJSON.Position>();
          if (view) {
            for (const region of regions) {
              if (!rows.has(region.properties.id)) continue;
              const point = visiblePoint(region.geometry, view);
              if (point) inView.set(region.properties.id, point);
            }
          }
          (map.getSource(DIAMONDS) as GeoJSONSource).setData({
            type: 'FeatureCollection',
            features: ids.flatMap((id) => {
              const coordinates = inView.get(id) ?? points.get(id);
              return coordinates
                ? [
                    {
                      type: 'Feature' as const,
                      properties: { id, level: rows.get(id)!.danger.max },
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
            // the pointer may be on a diamond that goes, and not move
            unhover();
            // the colours and diamonds of the ended ratings go, whatever becomes of the request for the next ones
            refreshStyles();
            if (shown()) void loadRatings();
          }, delay);
        }
        // true once the ratings are fetched again (the card of a region then reads them anew)
        function loadRatings(): Promise<boolean> {
          const now = Date.now();
          if (ratingsLoading || (ratingsLoadedAt && now - ratingsLoadedAt < RATINGS_MAX_AGE && now < ratingsExpireAt)) {
            return Promise.resolve(false);
          }
          ratingsLoading = true;
          return avalancheBulletins
            .getLatestDays()
            .then((rows) => {
              if (removed) return false;
              ratings = rows;
              // none (the harvest has not run yet): not kept for the freshness window, asked again the next time
              ratingsLoadedAt = rows.length ? Date.now() : 0;
              // the first to end of those still current
              ratingsExpireAt = Math.min(
                Infinity,
                ...rows.filter((row) => isCurrent(row)).map((row) => Date.parse(row.danger.validEnd ?? '') || Infinity)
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
            .getRegions(useLanguageStore().current)
            .then((list) => {
              // none (an empty database): asked again the next time
              if (!list.length || removed) return;
              covered = new Set(list.filter((region) => region.service).map((region) => region.id));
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

        const onMoveEnd = () => {
          if (shown() && regions.length) updateDiamonds();
        };
        map.on('moveend', onMoveEnd);
        base.onRemove(() => map.off('moveend', onMoveEnd));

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

        // the owner of the card in the sheet: hiding the overlay closes its card, not that of another overlay
        const owner = Symbol(REGIONS);
        // the region of the card, to show a refreshed rating only on the card of that region
        let selected: string | null = null;
        const close = () => {
          selected = null;
          host.sheet.close(owner);
        };
        // only the cursor set here is taken away, not that of another overlay
        let hovering = false;
        const unhover = () => {
          if (!hovering) return;
          hovering = false;
          map.getCanvas().style.cursor = '';
        };
        base.onRemove(unhover);
        watch(
          shown,
          (show) => {
            for (const id of layerIds) map.setLayoutProperty(id, 'visibility', visibility(show));
            if (show) {
              load();
              // the map may have moved while it was hidden
              if (regions.length) updateDiamonds();
            } else {
              close();
              unhover();
            }
          },
          { immediate: true }
        );

        // --- the card of a region
        const country = (code: string | null | undefined) => {
          if (!code) return null;
          try {
            return new Intl.DisplayNames([useLanguageStore().current], { type: 'region' }).of(code) ?? code;
          } catch {
            return code;
          }
        };
        const ratingOf = (regionId: string): BulletinSheetData['rating'] => {
          const row: RatedRow | undefined = ratedRows(ratings).get(regionId);
          return row
            ? {
                level: row.danger.max,
                groupId: row.danger.groupId ?? undefined,
                problems: row.danger.problems,
                validEnd: row.danger.validEnd ?? undefined,
              }
            : null;
        };
        const show = (data: BulletinSheetData, event?: MapMouseEvent) => {
          host.sheet.open(
            BulletinSheet,
            {
              data,
              'onOpen-bulletin': () => {
                host.openBulletin({ regionId: data.regionId, name: data.name ?? data.regionId });
                close();
              },
            },
            event,
            // a ski route under the click may still answer: it takes the place of the card
            { owner, underRoutes: true }
          );
          selected = data.regionId;
        };

        // the diamond under the pointer, on what is drawn of it
        const diamondAt = (event: MapMouseEvent, hits: MapGeoJSONFeature[]) => {
          // it grows in the first zoom it shows at (`icon-size`)
          const size = Math.min(map.getZoom() - DIAMOND_MIN_ZOOM_MAPLIBRE, 1);
          if (size <= 0) return undefined;
          return hits.find((hit) => {
            if (hit.layer.id !== DIAMONDS) return false;
            const centre = map.project((hit.geometry as GeoJSON.Point).coordinates as [number, number]);
            const { x, y } = event.point;
            return onDiamond((x - centre.x) / size, (y - centre.y) / size, hit.properties.level as number);
          });
        };
        // the region of a click: the one of the diamond there, else anywhere in it as long as it has its colour (the fills are
        // still found under the pointer after, with nothing to see)
        const regionAt = (event: MapMouseEvent, hits: MapGeoJSONFeature[]) => {
          const diamond = diamondAt(event, hits);
          if (diamond) return regions.find((region) => region.properties.id === diamond.properties.id)?.properties;
          if (map.getZoom() >= BORDER_ZOOM_MAPLIBRE) return undefined;
          return hits.find((hit) => hit.layer.id !== DIAMONDS)?.properties as AvalancheRegionProperties | undefined;
        };

        base.addHandler(host, {
          priority: 50,
          layers: [NEUTRAL, RATED, DIAMONDS],
          onClick(event, hits: MapGeoJSONFeature[]) {
            if (!shown()) return false;
            const region = regionAt(event, hits);
            const regionId = region?.id;
            // a document or a track over the region has the click
            if (!region || !regionId || host.hasDocumentAt(event)) {
              close();
              return false;
            }
            if (host.directBulletin) {
              // a long session: the colours of the map may be over by now
              void loadRatings();
              host.openBulletin({ regionId, name: region.name ?? regionId });
              return true;
            }
            const data: BulletinSheetData = {
              regionId,
              name: region.name ?? null,
              country: country(region.country),
              rating: ratingOf(regionId),
            };
            // a long session: the ratings may be over by now, asked again for the next click
            void loadRatings().then((refreshed) => {
              // the card of the same region, still open (not closed, nor the one of another region or overlay since): shows
              // the new rating
              if (refreshed && selected === regionId && host.sheet.isOpen(owner)) {
                show({ ...data, rating: ratingOf(regionId) });
              }
            });
            show(data, event);
            return true;
          },
        });
        base.onRemove(close);
        // the pointer cursor on a diamond. A handler of its own: the regions are not looked for at each move
        base.addHandler(host, {
          priority: 50,
          layers: [DIAMONDS],
          onHover(event, hits: MapGeoJSONFeature[]) {
            // a document or a track over the diamond has the pointer, as it has the click
            if (!shown() || !diamondAt(event, hits) || host.hasDocumentAt(event)) {
              unhover();
              return false;
            }
            hovering = true;
            map.getCanvas().style.cursor = 'pointer';
            return true;
          },
        });
      });
    },
    remove: () => base.stop(),
  };
}
