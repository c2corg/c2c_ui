// An overlay of icons from the API of Yeti (weather stations, ROMMA and FlowCapt stations, FFVL beacons, Data-Avalanche):
// the points of a GeoJSON file as a symbol layer, each opening its card when clicked. They differ by their icon, their
// card and the data they ask the store for: IconOverlayConfig
import type { FeatureCollection, Point } from 'geojson';
import type {
  ExpressionSpecification,
  FilterSpecification,
  GeoJSONSource,
  Map as MapLibreMap,
  MapGeoJSONFeature,
} from 'maplibre-gl';
import { computed, type Component, watch } from 'vue';

import { addSvgImage, svgDataUrl } from './icon-images';
import { overlayScope, type OverlayHost, type Translate, visibility, type YetiOverlay } from './overlay';

import type { MapAnchors } from '@/components/map/map-extension';
import { useYetixStore } from '@/components/yeti/yetix';
import type { SelectorLayer } from '@/components/yeti/yetix-types';
import { notify } from '@/js/toast';

const ICON_SIZE = 26;
const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] };
const HOVER = (id: string) => `${id}-hover`;
// the icon under the pointer is a third bigger
const RAISED = 1.3;
// the zooms between which the icons of a crowded overlay grow to their size (`zoomedOut`)
const ZOOMS = [6, 10];
// no feature has this id
const NONE: FilterSpecification = ['==', ['id'], -1];

export type IconOverlayName = 'nivoses' | 'romma' | 'flowcapt' | 'ffvl' | 'dataAvalanche';

export interface IconOverlayConfig {
  // the name of its data in the store: nivoses, showNivoses, setNivoses, fetchNivoses...
  name: IconOverlayName;
  // the id of its layer and its source
  id: string;
  // the place in the click chain: the higher the layer is, the lower the number
  priority: number;
  // the place of its button among the overlays of Yeti
  index: number;
  // only on the maps that offer the overlays of winter (the `snow-overlays` of C2cMap)
  snow?: boolean;
  // for a crowded overlay, the scale of its icons zoomed out
  zoomedOut?: number;
  // what to tell the user when its data cannot be read, or has no point at all (all of them are asked for: none is no
  // answer); if absent, a failure is only logged
  unavailable?: (translate: Translate) => string;
  // its icons, SVG by image name
  images: (translate: Translate) => Record<string, string>;
  // the image of a feature, 'default' for all if absent
  imageOf?: (properties: Record<string, unknown>) => string;
  // the features shown, from the state of the store (undefined: all)
  filter?: () => FilterSpecification | undefined;
  // its button, without what the store gives it
  selector: (translate: Translate) => Pick<SelectorLayer, 'title' | 'image' | 'small' | 'contentComponent'>;
  // its card in the sheet of the map, given the image of its icon (`icon`) besides these props. `together`: the
  // properties of every feature under the click, the first included, for a card that lets the user choose among them
  card: (
    properties: Record<string, unknown>,
    together: Record<string, unknown>[]
  ) => { component: Component; props: Record<string, unknown> };
}

const capitalized = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);

export function iconOverlay(config: IconOverlayConfig, $gettext: Translate): YetiOverlay {
  const base = overlayScope();
  const Yetix = useYetixStore();
  // the store by name: its state, its getter of what is shown, its mutations and its request
  const store = Yetix as unknown as Record<string, unknown>;
  const Name = capitalized(config.name);
  const enabled = () => store['show' + Name] as boolean;
  const setShown = store['setShow' + Name] as (show: boolean) => void;
  const setData = store['set' + Name] as (data: unknown[]) => void;
  const fetchData = store['fetch' + Name] as () => Promise<{ data: FeatureCollection<Point> }>;

  // the size of the icons, `scale` times the usual one
  const iconSize = (scale: number): number | ExpressionSpecification =>
    config.zoomedOut === undefined
      ? scale
      : ['interpolate', ['linear'], ['zoom'], ZOOMS[0], scale * config.zoomedOut, ZOOMS[1], scale];

  return {
    add(map: MapLibreMap, anchors: MapAnchors, host: OverlayHost) {
      // switched on (the store, shared by the maps) and offered by this one
      const shown = () => enabled() && (!config.snow || host.snowOverlays());
      base.start(map, () => {
        base.addSource(map, config.id, { type: 'geojson', data: EMPTY, generateId: true });
        base.addLayer(
          map,
          {
            id: config.id,
            type: 'symbol',
            source: config.id,
            layout: {
              visibility: 'none',
              'icon-image': ['get', 'icon'],
              'icon-allow-overlap': true,
              'icon-size': iconSize(1),
            },
          },
          anchors.points
        );
        // the icon under the pointer, raised: a layer of its own, as a layout property takes no feature state
        base.addLayer(
          map,
          {
            id: HOVER(config.id),
            type: 'symbol',
            source: config.id,
            filter: NONE,
            layout: {
              visibility: 'none',
              'icon-image': ['get', 'icon'],
              'icon-allow-overlap': true,
              'icon-size': iconSize(RAISED),
            },
          },
          anchors.points
        );

        const selector = computed(() => ({
          ...config.selector($gettext),
          checked: shown(),
          action: () => setShown(!shown()),
        }));
        watch(selector, (value) => Yetix.addLayerToOverlaysLayersSelector({ ...value }, config.index), {
          immediate: true,
          deep: true,
        });

        let removed = false;
        base.onRemove(() => (removed = true));
        let loading: Promise<void> | null = null;
        let loaded = false;
        // the icons, then the data: a symbol whose icon is not there yet is not drawn
        const load = () => {
          if (loaded || loading) return;
          loading = Promise.all(
            Object.entries(config.images($gettext)).map(([name, svg]) =>
              addSvgImage(map, `${config.id}-${name}`, svg, ICON_SIZE)
            )
          )
            .then(() => fetchData())
            .then(({ data }) => {
              if (removed) return;
              if (config.unavailable && !data.features.length) throw new Error(`No data for ${config.id}`);
              // what the panels read from the store: the properties
              setData(data.features.map((feature) => feature.properties ?? {}));
              (map.getSource(config.id) as GeoJSONSource).setData({
                ...data,
                features: data.features.map((feature) => ({
                  ...feature,
                  properties: {
                    ...feature.properties,
                    icon: `${config.id}-${config.imageOf?.(feature.properties ?? {}) ?? 'default'}`,
                  },
                })),
              });
              loaded = true;
            })
            .catch((error) => {
              console.warn(error);
              if (!removed && config.unavailable) notify(config.unavailable($gettext), 'is-warning');
            })
            .finally(() => (loading = null));
        };

        // the owner of the card in the sheet: hiding this overlay closes its card, not that of another
        const owner = Symbol(config.id);
        let hovered: number | string | null = null;
        const unhover = () => {
          if (hovered === null) return;
          map.setFilter(HOVER(config.id), NONE);
          hovered = null;
          map.getCanvas().style.cursor = '';
        };
        const close = () => {
          host.sheet.close(owner);
        };

        watch(
          shown,
          (show) => {
            map.setLayoutProperty(config.id, 'visibility', visibility(show));
            map.setLayoutProperty(HOVER(config.id), 'visibility', visibility(show));
            if (show) load();
            else {
              close();
              unhover();
            }
          },
          { immediate: true }
        );
        if (config.filter) {
          const filter = config.filter;
          watch(filter, (value) => map.setFilter(config.id, value ?? null), { immediate: true });
        }

        base.addHandler(host, {
          priority: config.priority,
          layers: [config.id],
          onClick(event, hits: MapGeoJSONFeature[]) {
            if (!shown()) return false;
            const hit = hits[0];
            if (!hit) {
              close();
              return false;
            }
            const { component, props } = config.card(
              hit.properties,
              hits.map(({ properties }) => properties)
            );
            const icon = svgDataUrl(config.images($gettext)[config.imageOf?.(hit.properties) ?? 'default']);
            host.sheet.open(component, { ...props, icon }, event, { owner });
            return true;
          },
          onHover(_event, hits: MapGeoJSONFeature[]) {
            const hit = shown() ? hits[0] : undefined;
            if (!hit || hit.id === undefined) {
              unhover();
              return false;
            }
            if (hovered !== hit.id) {
              unhover();
              hovered = hit.id;
              map.setFilter(HOVER(config.id), ['==', ['id'], hit.id]);
            }
            map.getCanvas().style.cursor = 'pointer';
            return true;
          },
        });
        base.onRemove(close);
      });
    },
    remove: () => base.stop(),
  };
}
