// The risk computed by YETI (the "Risque" layer): the image of the answer over the map, multiplied onto it, and the area
// it was computed for, a frame around it
import type { GeoJSONSource, ImageSource, Map as MapLibreMap } from 'maplibre-gl';
import { computed, watch } from 'vue';

import { loadImage } from './icon-images';
import { overlayScope, type OverlayHost, type Translate, visibility, type YetiOverlay } from './overlay';
import { imageCoordinates, parseYetiResult, type YetiResult } from './yeti-result';

import type { MapAnchors } from '@/components/map/map-extension';
import { useYetixStore } from '@/components/yeti/yetix';
import { extentToLonLat } from '@/js/geo/projection';

const IMAGE = 'yeti-risk';
const EXTENT = 'yeti-extent';
const EDGE = 'yeti-extent-edge';
const EMPTY = { type: 'FeatureCollection', features: [] } as GeoJSON.FeatureCollection;
// a transparent pixel for a reset, given to the source as it is (`image`, not `url`): a reset made by an image that loads
// could come after the next result and replace it
const emptyImage = () => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  return canvas;
};
const NOWHERE: [[number, number], [number, number], [number, number], [number, number]] = [
  [0, 1],
  [1, 1],
  [1, 0],
  [0, 0],
];

// the frame of the area computed: a donut, its hole the area, its ring a tenth of its size around it, in EPSG:3857
const ring = (box: number[]) => {
  const [west, south, east, north] = extentToLonLat(box);
  return [
    [west, south],
    [west, north],
    [east, north],
    [east, south],
    [west, south],
  ];
};

export function extentDonut(extent: number[]): GeoJSON.Feature<GeoJSON.Polygon> {
  const buffer = Math.max(extent[2] - extent[0], extent[3] - extent[1]) / 10;
  const outer = [extent[0] - buffer, extent[1] - buffer, extent[2] + buffer, extent[3] + buffer];
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring(outer), ring(extent)] } };
}

// the edge of the area computed
export const extentEdge = (extent: number[]): GeoJSON.Feature<GeoJSON.LineString> => ({
  type: 'Feature',
  properties: {},
  geometry: { type: 'LineString', coordinates: ring(extent) },
});

export function riskOverlay($gettext: Translate): YetiOverlay {
  const base = overlayScope();
  const Yetix = useYetixStore();

  return {
    add(map: MapLibreMap, anchors: MapAnchors, host: OverlayHost) {
      base.start(map, () => {
        // no url, here or in updateImage: MapLibre fetches it, and the Content-Security-Policy of the site
        // (docker/nginx.conf, connect-src) blocks the fetch of a data: one. The image is decoded here instead (img-src)
        base.addSource(map, IMAGE, { type: 'image', coordinates: NOWHERE });
        base.addSource(map, EXTENT, { type: 'geojson', data: EMPTY });
        base.addSource(map, EDGE, { type: 'geojson', data: EMPTY });
        // the risk is multiplied onto the map, in its colours (the blend of the pixels), under the names and lines
        base.addLayer(
          map,
          {
            id: IMAGE,
            type: 'raster',
            source: IMAGE,
            layout: { visibility: 'none' },
            paint: {
              'raster-opacity': Yetix.YETI_LAYER_OPACITY,
              'raster-layer-blend': 'multiply',
              'raster-fade-duration': 0,
            },
          },
          anchors.overlays
        );
        base.addLayer(
          map,
          {
            id: EXTENT,
            type: 'fill',
            source: EXTENT,
            layout: { visibility: 'none' },
            paint: { 'fill-color': 'hsla(30, 100%, 60%, .45)' },
          },
          anchors.overlays
        );
        base.addLayer(
          map,
          {
            id: EDGE,
            type: 'line',
            source: EDGE,
            layout: { visibility: 'none' },
            paint: { 'line-color': 'hsla(30, 100%, 40%, 1)', 'line-width': 2 },
          },
          anchors.overlays
        );

        // its button of the layer panel: disabled until a risk is computed (the others: yeti-layer-sections)
        const selector = computed(() => ({
          title: $gettext('Risk'),
          checked: Yetix.showYeti,
          action: () => Yetix.setShowYeti(!Yetix.showYeti),
          disabled: {
            condition: !Yetix.yetiOk,
            title: $gettext('No risk to show yet'),
            message: $gettext('Compute one for a specific zone from the “Risk” tab'),
          },
          image: 'yeti-risk.jpg',
        }));
        // the opacity and the blend are the user's, in the selector: their defaults only when it is first registered
        watch(
          selector,
          (value) => {
            const current = Yetix.yetiLayersSelector[0];
            Yetix.addLayerToYetiLayersSelector(
              {
                ...value,
                opacity: current?.opacity ?? Yetix.YETI_LAYER_OPACITY,
                blendModes: current?.blendModes ?? true,
              },
              0
            );
          },
          { immediate: true, deep: true }
        );

        const shown = computed(() => Yetix.showYeti);
        const asked = computed(() => Yetix.yetiLayersSelector[0]);

        // the result of the answer in the store, once parsed: none while one is computed, or if its answer is not one
        let current: YetiResult | null = null;
        // nothing of the previous result stays: not its image, not its credits, and no risk to show
        function invalidate() {
          current = null;
          (map.getSource(IMAGE) as ImageSource).updateImage({ image: emptyImage(), coordinates: NOWHERE });
          host.setAttributions(IMAGE, []);
          Yetix.setYetiOk(false);
          Yetix.setYetiLegend(null);
        }
        base.onRemove(() => {
          current = null;
          host.setAttributions(IMAGE, []);
        });

        async function drawImage(result: YetiResult) {
          try {
            const image = await loadImage(result.image);
            // another result, none, or the map gone since
            if (current !== result) return;
            (map.getSource(IMAGE) as ImageSource).updateImage({ image, coordinates: imageCoordinates(result.bbox) });
          } catch (error) {
            if (current !== result) return;
            console.warn(error);
            invalidate();
            apply();
          }
        }

        watch(
          () => Yetix.yetiData,
          (data) => {
            if (!data) {
              // cleared before a new computation
              map.setLayoutProperty(IMAGE, 'visibility', 'none');
              (map.getSource(EXTENT) as GeoJSONSource).setData(EMPTY);
              (map.getSource(EDGE) as GeoJSONSource).setData(EMPTY);
              // not at the start, with nothing computed: the image of the source is the empty one
              if (current) invalidate();
              return;
            }
            let result: YetiResult;
            try {
              result = parseYetiResult(data);
            } catch (error) {
              console.warn(error);
              invalidate();
              apply();
              return;
            }
            current = result;
            void drawImage(result);
            host.setAttributions(IMAGE, result.attributions);
            Yetix.setYetiOk(true);
            Yetix.setYetiLegend(result.legend);
            apply();
          },
          { immediate: true }
        );
        watch(
          () => Yetix.yetiExtent,
          (extent) => {
            if (extent.length !== 4) return;
            (map.getSource(EXTENT) as GeoJSONSource).setData(extentDonut(extent));
            (map.getSource(EDGE) as GeoJSONSource).setData(extentEdge(extent));
          },
          { immediate: true }
        );
        watch([shown, () => Yetix.yetiOk, () => Yetix.yetiData], apply);
        watch(
          () => [asked.value?.opacity, asked.value?.blendModes],
          () => {
            const { opacity = Yetix.YETI_LAYER_OPACITY, blendModes = true } = asked.value ?? {};
            map.setPaintProperty(IMAGE, 'raster-opacity', opacity);
            map.setPaintProperty(IMAGE, 'raster-layer-blend', blendModes ? 'multiply' : 'normal');
          }
        );

        function apply() {
          const show = Yetix.showYeti && Yetix.yetiOk && !!Yetix.yetiData && !!current;
          map.setLayoutProperty(IMAGE, 'visibility', visibility(show));
          map.setLayoutProperty(EXTENT, 'visibility', visibility(show));
          map.setLayoutProperty(EDGE, 'visibility', visibility(show));
        }
      });
    },
    remove: () => base.stop(),
  };
}
