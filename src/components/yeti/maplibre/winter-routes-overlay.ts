// The winter hiking routes (ski routes): a WMS layer of the ENSG (raster tiles under the lines), the routes selected on the
// map drawn over it, and the legend. A click asks the WMS which route is there (GetFeatureInfo), from the longitude and
// latitude clicked and the bounds of the map: a raster has no feature to pick on the map. Shift adds to or takes from the
// selection, shown in the sheet of the map (WinterRouteSheet.vue). On the maps that offer it (the `snow-overlays` of
// C2cMap): Yeti adds it, the other maps load it when they first offer it; routes are selected where the map allows it
import type { GeoJSONSource, Map as MapLibreMap, MapMouseEvent } from 'maplibre-gl';
import { computed, watch } from 'vue';

import { ICON_MIN_ZOOM_MAPLIBRE } from './bulletins-overlay';
import { overlayScope, type OverlayHost, type Translate, visibility, type YetiOverlay } from './overlay';

import type { MapAnchors } from '@/components/map/map-extension';
import { winterRouteKey } from '@/components/map/winter-route';
import { useYetixStore } from '@/components/yeti/yetix';
import type { WinterRoute } from '@/components/yeti/yetix-types';
import { geometryToLonLat, fromLonLat } from '@/js/geo/projection';

const WMS = 'https://api.ensg.eu/geoserver/yeti/wms';
const ROUTES = 'yeti-winter-routes';
const SELECTED = 'yeti-winter-routes-selected';
const HALO = `${SELECTED}-halo`;
const ATTRIBUTION = '<a href="https://www.petzl.com/fondation/s/?language=fr">© PETZL</a>';
const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

const LAYER = 'yeti:TRACERANDOHIVERNALE';
// the routes, with the two sections of each joined, as asked on a click
const INFO_LAYER = 'yeti:TRACERANDOHIVERNALEFUSION';

// the tiles of the layer, as the template of a source
export const tilesUrl = `${WMS}?service=WMS&version=1.3.0&request=GetMap&layers=${LAYER}&styles=&format=image/png&transparent=true&crs=EPSG:3857&width=256&height=256&bbox={bbox-epsg-3857}`;

// the question of what is at a pixel of the map: its bounds in EPSG:3857, its size, and the pixel
export function featureInfoUrl(
  bounds: { west: number; south: number; east: number; north: number },
  size: { width: number; height: number },
  pixel: { x: number; y: number }
): string {
  const [west, south] = fromLonLat([bounds.west, bounds.south]);
  const [east, north] = fromLonLat([bounds.east, bounds.north]);
  const params = new URLSearchParams({
    service: 'WMS',
    version: '1.3.0',
    request: 'GetFeatureInfo',
    layers: INFO_LAYER,
    query_layers: INFO_LAYER,
    styles: '',
    crs: 'EPSG:3857',
    bbox: [west, south, east, north].join(','),
    width: String(Math.round(size.width)),
    height: String(Math.round(size.height)),
    i: String(Math.round(pixel.x)),
    j: String(Math.round(pixel.y)),
    info_format: 'application/json',
    feature_count: '1',
  });
  return `${WMS}?${params}`;
}

// the half side, in pixels, of the window around a click on a tilted map
const WINDOW = 40;

// On a tilted or rotated map, use a small ground window around the click instead of the full viewport.
export function questionAt(map: MapLibreMap, point: { x: number; y: number }) {
  if (!map.getPitch() && !map.getBearing()) {
    const bounds = map.getBounds();
    const canvas = map.getCanvas();
    return {
      bounds: { west: bounds.getWest(), south: bounds.getSouth(), east: bounds.getEast(), north: bounds.getNorth() },
      size: { width: canvas.clientWidth, height: canvas.clientHeight },
      pixel: point,
    };
  }
  const center = map.unproject([point.x, point.y]);
  const around = [
    center,
    map.unproject([point.x - WINDOW, point.y]),
    map.unproject([point.x + WINDOW, point.y]),
    map.unproject([point.x, point.y - WINDOW]),
    map.unproject([point.x, point.y + WINDOW]),
  ];
  const lngs = around.map((lngLat) => lngLat.lng);
  const lats = around.map((lngLat) => lngLat.lat);
  const bounds = {
    west: Math.min(...lngs),
    south: Math.min(...lats),
    east: Math.max(...lngs),
    north: Math.max(...lats),
  };
  const [, south] = fromLonLat([0, bounds.south]);
  const [, north] = fromLonLat([0, bounds.north]);
  const [, y] = fromLonLat([0, center.lat]);
  const size = 2 * WINDOW + 1;
  return {
    bounds,
    size: { width: size, height: size },
    // The WMS image is linear in Mercator meters, not in screen pixels or latitude.
    pixel: {
      x: Math.min(size - 1, Math.floor((size * (center.lng - bounds.west)) / (bounds.east - bounds.west))),
      y: Math.min(size - 1, Math.floor((size * (north - y)) / (north - south))),
    },
  };
}

// the geometry GeoServer answers in the CRS of the request (EPSG:3857, in metres): degrees, as the store holds routes.
// Always converted: the overlay asks for no other CRS, and no test on the values tells metres from degrees near 0
export function routeInDegrees(feature: WinterRoute): WinterRoute {
  return { ...feature, geometry: geometryToLonLat(feature.geometry) };
}

export function winterRoutesOverlay($gettext: Translate): YetiOverlay {
  const base = overlayScope();
  const Yetix = useYetixStore();

  return {
    add(map: MapLibreMap, anchors: MapAnchors, host: OverlayHost) {
      base.start(map, () => {
        base.addSource(map, ROUTES, {
          type: 'raster',
          tiles: [tilesUrl],
          tileSize: 256,
        });
        base.addSource(map, SELECTED, { type: 'geojson', data: EMPTY });
        const hidden = { visibility: 'none' } as const;
        // from the zoom of the diamonds of the bulletins, and over their regions (the layers of the overlays): the routes
        // are the detail of what the bulletins say, they are not drawn at the zoom of a massif
        base.addLayer(
          map,
          { id: ROUTES, type: 'raster', source: ROUTES, minzoom: ICON_MIN_ZOOM_MAPLIBRE, layout: hidden },
          anchors.lines
        );
        base.addLayer(
          map,
          {
            id: HALO,
            type: 'line',
            source: SELECTED,
            layout: { ...hidden, 'line-join': 'round', 'line-cap': 'round' },
            paint: { 'line-color': 'hsla(10, 95%, 50%, 0.5)', 'line-width': 16 },
          },
          anchors.lines
        );
        base.addLayer(
          map,
          {
            id: SELECTED,
            type: 'line',
            source: SELECTED,
            layout: { ...hidden, 'line-join': 'round', 'line-cap': 'round' },
            paint: { 'line-color': 'rgb(30, 30, 30)', 'line-width': 4 },
          },
          anchors.lines
        );

        // switched on (the store, shared by the maps) and offered by this one
        const shown = () => Yetix.showWinterRoute && host.snowOverlays();

        const selector = computed(() => ({
          id: 'winter-route',
          title: $gettext('Winter hiking routes'),
          checked: Yetix.showWinterRoute,
          action: () => Yetix.setShowWinterRoute(!Yetix.showWinterRoute),
          image: 'winter-route.png',
        }));
        watch(selector, (value) => Yetix.addLayerToOverlaysLayersSelector({ ...value }, 1), {
          immediate: true,
          deep: true,
        });

        const legend = () => [
          { title: $gettext('Winter hiking routes'), image: 'winter-route-icon1.png' },
          {
            title: $gettext('Tricky sections'),
            text: $gettext(
              'Some routes feature tricky sections where there is a risk of slipping dangerously (risk of impact or falling from a great height), falling into crevasses, collapsing seracs or drowning after falling through the ice on a mountain lake. To reduce the risk of slipping, it is often advisable to progress on foot, wearing crampons and suitably secured with rope.'
            ),
            image: 'winter-route-icon2.png',
          },
        ];
        watch(
          shown,
          (show) => {
            for (const id of [ROUTES, HALO, SELECTED]) map.setLayoutProperty(id, 'visibility', visibility(show));
            Yetix.setWinterRouteLegend(show ? legend() : null);
            host.setAttributions(ROUTES, show ? [ATTRIBUTION] : []);
            // a hidden layer has no selection
            if (!show) Yetix.setWinterRoutes([]);
          },
          { immediate: true }
        );
        base.onRemove(() => {
          Yetix.setWinterRouteLegend(null);
          host.setAttributions(ROUTES, []);
          // nor has a map that goes: the store is shared by the maps
          Yetix.setWinterRoutes([]);
        });

        // the selection is in the store: the sheet of the map shows it, the page adds it and clears it
        watch(
          () => Yetix.winterRoutes,
          (routes) =>
            (map.getSource(SELECTED) as GeoJSONSource).setData({
              type: 'FeatureCollection',
              features: routes.map((route) => ({ ...route, id: undefined })),
            }),
          { immediate: true, deep: true }
        );

        let removed = false;
        base.onRemove(() => (removed = true));
        // A click without shift starts a selection, as a sheet opened or closed does (resetCount): the answers of the
        // clicks before it are no longer wanted. The clicks with shift add to the selection of the clicks before them:
        // their answers are applied in the order of the clicks, whichever comes first (`applied`: the application of the
        // last click, and `appliedFor` its resetCount: a click with shift does not wait for answers no longer wanted)
        let applied: Promise<void> = Promise.resolve();
        let appliedFor = host.resetCount();
        const select = (event: MapMouseEvent) => {
          const shift = (event.originalEvent as MouseEvent).shiftKey;
          const { bounds, size, pixel } = questionAt(map, event.point);
          const asked = host.resetCount();
          // all the clicks of the map: the card that a click opened after this one asked is not for this answer to close
          const click = host.clickCount();
          const answer = fetch(featureInfoUrl(bounds, size, pixel))
            .then(async (response) => {
              if (!response.ok) throw new Error(`Winter route lookup failed: HTTP ${response.status}`);
              const json = (await response.json()) as GeoJSON.FeatureCollection;
              if (json?.type !== 'FeatureCollection' || !Array.isArray(json.features)) {
                throw new Error('Expected a FeatureCollection from the winter route lookup');
              }
              return json;
            })
            // settled as soon as it is: a failure waits for the clicks before it without being unhandled meanwhile
            .then(
              (json) => ({ json }),
              (error: unknown) => ({ error })
            );
          // the request is made at once, its answer applied after those of the clicks before it (a click without shift does
          // not wait for them: they are dropped)
          const previous = shift && asked === appliedFor ? applied : Promise.resolve();
          appliedFor = asked;
          applied = previous
            .then(() => answer)
            .then((outcome) => {
              if ('error' in outcome) throw outcome.error;
              const { json } = outcome;
              if (removed || !shown() || asked !== host.resetCount()) return;
              // without shift, the selection starts again; getFeatureInfo gives one route
              const next = shift ? [...Yetix.winterRoutes] : [];
              const found = json.features.length ? routeInDegrees(json.features[0] as WinterRoute) : undefined;
              if (found) {
                const same = next.findIndex((route) => winterRouteKey(route) === winterRouteKey(found));
                // shift on a route selected takes it from the selection
                if (same >= 0) next.splice(same, 1);
                else next.push(found);
                // what another layer opened under this click goes: the route is what was meant
                if (click === host.clickCount()) host.popup.close();
              }
              Yetix.setWinterRoutes(next);
            })
            .catch((error) => console.warn(error));
        };

        // asked on each click: a raster has nothing to pick on the map. It cannot say at once whether a route is there,
        // so the layers under it get the click as well. A document or a track under the pointer has it
        base.addHandler(host, {
          priority: 45,
          onClick(event) {
            const asks = shown() && host.skiRoutesSelectable() && map.getZoom() >= ICON_MIN_ZOOM_MAPLIBRE;
            if (asks && !host.hasDocumentAt(event)) select(event);
            return false;
          },
        });
      });
    },
    remove: () => base.stop(),
  };
}
