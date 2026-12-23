// The area YETI covers (the "Couverture" layer, "Extent" in the panel): drawn with a halo and an edge, and, from far away,
// the map outside it is whitened: the base layers and the slopes are shown in the area only
import { booleanIntersects } from '@turf/boolean-intersects';
import { difference } from '@turf/difference';
import { featureCollection, polygon } from '@turf/helpers';
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from 'geojson';
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import { computed, watch } from 'vue';

import { overlayScope, type Translate, visibility, type YetiOverlay } from './overlay';

import type { MapAnchors } from '@/components/map/map-extension';
import { useYetixStore } from '@/components/yeti/yetix';

const AREAS = 'yeti-coverage';
const MASK = 'yeti-coverage-mask';
const HALO = 'yeti-coverage-halo';
const EDGE = 'yeti-coverage-edge';
const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] };

type Area = Feature<Polygon | MultiPolygon>;

// Yeti's zoom is that of OpenLayers (256 pixel tiles), MapLibre's is one less
const ZOOM_OFFSET = 1;

// the world, minus the areas: what is whitened. Null when the areas fill it, or when there is none
export function coverageMask(areas: Area[]): Area | null {
  const world = polygon([
    [
      [-180, -85.06],
      [180, -85.06],
      [180, 85.06],
      [-180, 85.06],
      [-180, -85.06],
    ],
  ]);
  return areas.length ? difference(featureCollection<Polygon | MultiPolygon>([world, ...areas])) : world;
}

// is some of the area in the view (west, south, east, north)?
export function viewIsCovered(areas: Area[], [west, south, east, north]: number[]): boolean {
  const view = polygon([
    [
      [west, south],
      [east, south],
      [east, north],
      [west, north],
      [west, south],
    ],
  ]);
  return areas.some((area) => booleanIntersects(view, area));
}

export function coverageOverlay($gettext: Translate): YetiOverlay {
  const base = overlayScope();
  const Yetix = useYetixStore();
  let areas: Area[] = [];

  return {
    add(map: MapLibreMap, anchors: MapAnchors) {
      base.start(map, () => {
        base.addSource(map, AREAS, { type: 'geojson', data: EMPTY });
        base.addSource(map, MASK, { type: 'geojson', data: EMPTY });
        const hidden = { visibility: 'none' } as const;
        // the base layers and the slopes outside the area are whitened (white, opaque), when the map is far enough for the
        // area to be seen whole: above, the pixels of YETI are there to tell. The risk and the overlays are drawn over it
        base.addLayer(
          map,
          {
            id: MASK,
            type: 'fill',
            source: MASK,
            maxzoom: Yetix.BLEND_MODES_MAX_ZOOM - ZOOM_OFFSET + 0.05,
            layout: hidden,
            paint: { 'fill-color': 'white', 'fill-antialias': false },
          },
          anchors.overlays
        );
        base.addLayer(
          map,
          {
            id: HALO,
            type: 'line',
            source: AREAS,
            layout: { ...hidden, 'line-join': 'round' },
            paint: { 'line-color': 'rgba(0, 0, 0, 0.2)', 'line-width': 14 },
          },
          anchors.overlays
        );
        base.addLayer(
          map,
          {
            id: EDGE,
            type: 'line',
            source: AREAS,
            layout: { ...hidden, 'line-join': 'round' },
            paint: { 'line-color': 'rgba(0, 0, 0, 0.75)', 'line-width': 1 },
          },
          anchors.overlays
        );

        const selector = computed(() => ({
          title: $gettext('Extent'),
          checked: Yetix.showAreas,
          action: () => Yetix.setShowAreas(!Yetix.showAreas),
          disabled: {
            condition: Yetix.mapZoom > Yetix.BLEND_MODES_MAX_ZOOM,
            title: $gettext('Disabled at this zoom level'),
            message: $gettext('Zoom out and it will be OK'),
          },
          image: 'yeti-extent.jpg',
        }));
        watch(selector, (value) => Yetix.addLayerToYetiLayersSelector({ ...value }, 1), {
          immediate: true,
          deep: true,
        });

        const show = () => {
          for (const id of [MASK, HALO, EDGE]) map.setLayoutProperty(id, 'visibility', visibility(Yetix.showAreas));
        };
        watch(() => Yetix.showAreas, show, { immediate: true });

        // is the view in the area? (the form says so)
        const check = () => {
          const bounds = map.getBounds();
          Yetix.setAreaOk(
            !areas.length ||
              viewIsCovered(areas, [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()])
          );
        };
        map.on('moveend', check);
        base.onRemove(() => map.off('moveend', check));

        let removed = false;
        base.onRemove(() => (removed = true));
        Yetix.fetchAreas().then(
          ({ data }) => {
            if (removed) return;
            areas = ((data as FeatureCollection).features ?? []).filter(
              (feature): feature is Area =>
                feature.geometry?.type === 'Polygon' || feature.geometry?.type === 'MultiPolygon'
            );
            // the route panels read them (the elevation profile says when a point is out of the area)
            Yetix.setAreas(areas.map(({ geometry }) => ({ geometry })));
            (map.getSource(AREAS) as GeoJSONSource).setData(featureCollection(areas));
            const mask = coverageMask(areas);
            (map.getSource(MASK) as GeoJSONSource).setData(mask ? featureCollection([mask]) : EMPTY);
            check();
          },
          // the area stays unknown: the form does not refuse the view
          (error) => console.warn(error)
        );
      });
    },
    remove: () => base.stop(),
  };
}
