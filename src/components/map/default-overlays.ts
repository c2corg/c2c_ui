// The overlays of the layer panel that are not tracks, waypoints nor sensitive areas: the avalanche bulletins,
// Data-Avalanche, the ski routes, the weather stations, the ROMMA stations, the FlowCapt sensors, the FFVL beacons
// the airspaces and the public transport. ROMMA, FlowCapt and FFVL beacons are offered by every map; the airspaces by the maps of the
// documents, the lists and /map (the `airspaces-overlay` of C2cMap, airspaces-overlay.ts), as the public transport (`transport-overlay`, transport-overlay.ts); the others by the maps of
// winter (the `snow-overlays` of C2cMap). The icons are drawn by icon overlays, which ask for their data when first
// shown; the bulletins and the ski routes by overlays of their own, loaded when first offered. What is shown is kept by
// the Yetix store (its overlays of the map are stored with it), so a layer is shown when it is switched on and offered
import { computed, type Component } from 'vue';

import type { OverlayChipLayer } from './OverlayChip.vue';
import { AIRSPACE_COLORS } from './airspaces';
import type { PointOverlayId } from './map-url-state';
import {
  airspaceGlyph,
  dataAvalancheGlyph,
  ffvlGlyph,
  letterGlyph,
  lineGlyph,
  weatherStationGlyph,
} from './overlay-glyphs';
import { TRANSPORT_COLOUR } from './transport';

import DataAvalancheLayerContent from '@/components/yeti/layers/DataAvalancheLayerContent.vue';
import WinterRouteLayerLegend from '@/components/yeti/layers/WinterRouteLayerLegend.vue';
import { diamondSvg } from '@/components/yeti/maplibre/diamond-icon';
import type { IconOverlayName } from '@/components/yeti/maplibre/icon-overlay';
import {
  DATA_AVALANCHE_COLOR,
  FLOWCAPT_COLOR,
  iconOverlays,
  NIVOSES_COLOR,
  ROMMA_COLOR,
} from '@/components/yeti/maplibre/icon-overlays';
import type { Translate } from '@/components/yeti/maplibre/overlay';
import { useYetixStore } from '@/components/yeti/yetix';

export interface DefaultOverlay {
  // in the store: show<Name> and setShow<Name>
  name: IconOverlayName | 'avalancheBulletins' | 'winterRoute' | 'airspaces' | 'transport';
  // in the URL (map-url-state.ts)
  id: PointOverlayId;
  layer: () => OverlayChipLayer;
  // only on the maps of winter
  snow?: boolean;
  // only on the maps that offer the airspaces
  airspaces?: boolean;
  // only on the maps that offer the public transport
  transport?: boolean;
  // what the user can set or read once it is shown, behind its gear (`onYeti`: the legend of Yeti is elsewhere)
  settings?: (onYeti: boolean) => Component | undefined;
}

export const DEFAULT_OVERLAYS: DefaultOverlay[] = [
  {
    name: 'avalancheBulletins',
    id: 'bulletins',
    layer: () => ({ title: 'Avalanche bulletins', glyph: diamondSvg(3) }),
    snow: true,
  },
  {
    name: 'dataAvalanche',
    id: 'data-avalanche',
    layer: () => ({ title: 'Data-Avalanche', glyph: dataAvalancheGlyph(DATA_AVALANCHE_COLOR) }),
    snow: true,
    settings: () => DataAvalancheLayerContent,
  },
  {
    name: 'winterRoute',
    id: 'winter-routes',
    layer: () => ({ title: 'Winter hiking routes', glyph: lineGlyph('#f5340a') }),
    snow: true,
    settings: (onYeti) => (onYeti ? undefined : WinterRouteLayerLegend),
  },
  {
    name: 'nivoses',
    id: 'nivoses',
    layer: () => ({ title: 'Weather stations', glyph: weatherStationGlyph(NIVOSES_COLOR) }),
    snow: true,
  },
  { name: 'romma', id: 'romma', layer: () => ({ title: 'ROMMA stations', glyph: letterGlyph('R', ROMMA_COLOR) }) },
  {
    name: 'flowcapt',
    id: 'flowcapt',
    layer: () => ({ title: 'FlowCapt sensors', glyph: letterGlyph('F', FLOWCAPT_COLOR) }),
  },
  { name: 'ffvl', id: 'ffvl', layer: () => ({ title: 'FFVL beacons', glyph: ffvlGlyph() }) },
  {
    name: 'airspaces',
    id: 'airspaces',
    layer: () => ({ title: 'Airspaces', glyph: airspaceGlyph(AIRSPACE_COLORS.controlled, AIRSPACE_COLORS.restricted) }),
    airspaces: true,
  },
  {
    name: 'transport',
    id: 'transport',
    layer: () => ({ title: 'Public transport lines', glyph: lineGlyph(TRANSPORT_COLOUR) }),
    transport: true,
  },
];

// the coverage of Yeti: on its map only, with its button in the section of Yeti. In the URL as the others
const COVERAGE = { name: 'areas', id: 'coverage' } as const;

// the chips of the overlays the map offers, whether each is shown, and the way to toggle it; and which are shown, as the
// ids of the URL. `snow`: the map is one of winter; `airspaces`, `transport`: it offers them; `onYeti`: it is the one of Yeti
export function useDefaultOverlayButtons({
  snow,
  airspaces = () => false,
  transport = () => false,
  onYeti,
}: {
  snow: () => boolean;
  airspaces?: () => boolean;
  transport?: () => boolean;
  onYeti: () => boolean;
}) {
  const store = useYetixStore() as unknown as Record<string, unknown>;
  const capitalized = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);
  const enabled = (name: string) => store['show' + capitalized(name)] as boolean;
  const setEnabled = (name: string, show: boolean, persist: boolean) =>
    (store['setShow' + capitalized(name)] as (show: boolean, persist: boolean) => void)(show, persist);
  const offered = (overlay: DefaultOverlay) =>
    (!overlay.snow || snow()) && (!overlay.airspaces || airspaces()) && (!overlay.transport || transport());
  // those of the URL of the map
  const linked = () => [...(onYeti() ? [COVERAGE] : []), ...DEFAULT_OVERLAYS.filter(offered)];
  const chips = DEFAULT_OVERLAYS.map((overlay) => ({ overlay, layer: overlay.layer() }));

  return {
    buttons: computed(() =>
      chips
        .filter(({ overlay }) => offered(overlay))
        .map(({ overlay, layer }) => ({
          name: overlay.name,
          layer,
          settings: overlay.settings?.(onYeti()),
          isShown: () => enabled(overlay.name),
          toggle: () => setEnabled(overlay.name, !enabled(overlay.name), true),
        }))
    ),
    // the ids of those shown, in the order of the list
    shownIds: () =>
      linked()
        .filter(({ name }) => enabled(name))
        .map(({ id }) => id),
    // a link shows these and hides the others, of those it can say, without changing the saved preferences
    showOnly(ids: readonly PointOverlayId[]) {
      for (const { name, id } of linked()) {
        const show = ids.includes(id);
        if (enabled(name) !== show) setEnabled(name, show, false);
      }
    },
  };
}

export { iconOverlays as defaultOverlays };
export type { Translate };
