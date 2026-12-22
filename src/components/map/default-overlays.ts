// The overlays of the layer panel that are not tracks, waypoints nor areas: the avalanche bulletins, Data-Avalanche, the
// ski routes, the Nivose beacons, the ROMMA stations, the FlowCapt sensors and the FF Vol Libre beacons. ROMMA, FlowCapt
// and FF Vol Libre are offered by every map; the others by the maps of winter (the `snow-overlays` of C2cMap). The icons
// are drawn by icon overlays, which ask for their data when first shown; the bulletins and the ski routes by overlays of
// their own, loaded when first offered. What is shown is kept by the Yetix store (its overlays of the map are stored with
// it), so a layer is shown when it is switched on and offered
import { computed, type Component } from 'vue';

import type { OverlayChipLayer } from './OverlayChip.vue';
import type { PointOverlayId } from './map-url-state';
import { dataAvalancheGlyph, ffvlGlyph, letterGlyph, lineGlyph } from './overlay-glyphs';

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
  name: IconOverlayName | 'avalancheBulletins' | 'winterRoute';
  // in the URL (map-url-state.ts)
  id: PointOverlayId;
  layer: () => OverlayChipLayer;
  // only on the maps of winter
  snow?: boolean;
  // Yeti draws it itself, and writes it in a key of its URL (yeti-url.ts)
  byYeti?: boolean;
  // what the user can set or read once it is shown, behind its gear (`onYeti`: the legend of Yeti is elsewhere)
  settings?: (onYeti: boolean) => Component | undefined;
}

export const DEFAULT_OVERLAYS: DefaultOverlay[] = [
  {
    name: 'avalancheBulletins',
    id: 'bulletins',
    layer: () => ({ title: 'Avalanche bulletins', glyph: diamondSvg(3) }),
    snow: true,
    byYeti: true,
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
    byYeti: true,
    settings: (onYeti) => (onYeti ? undefined : WinterRouteLayerLegend),
  },
  {
    name: 'nivoses',
    id: 'nivoses',
    layer: () => ({ title: 'Nivose beacons', glyph: letterGlyph('N', NIVOSES_COLOR) }),
    snow: true,
  },
  { name: 'romma', id: 'romma', layer: () => ({ title: 'ROMMA stations', glyph: letterGlyph('R', ROMMA_COLOR) }) },
  {
    name: 'flowcapt',
    id: 'flowcapt',
    layer: () => ({ title: 'FlowCapt sensors', glyph: letterGlyph('F', FLOWCAPT_COLOR) }),
  },
  { name: 'ffvl', id: 'ffvl', layer: () => ({ title: 'FF Vol Libre', glyph: ffvlGlyph() }) },
];

// the chips of the overlays the map offers, whether each is shown, and the way to toggle it; and which are shown, as the
// ids of the URL. `snow`: the map is one of winter; `onYeti`: it is the one of Yeti
export function useDefaultOverlayButtons({ snow, onYeti }: { snow: () => boolean; onYeti: () => boolean }) {
  const store = useYetixStore() as unknown as Record<string, unknown>;
  const capitalized = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);
  const enabled = (name: string) => store['show' + capitalized(name)] as boolean;
  const setEnabled = (name: string, show: boolean, persist: boolean) =>
    (store['setShow' + capitalized(name)] as (show: boolean, persist: boolean) => void)(show, persist);
  const offered = (overlay: DefaultOverlay) => !overlay.snow || snow();
  // those of the URL of the map: Yeti writes its own ones in its own key
  const linked = () => DEFAULT_OVERLAYS.filter((overlay) => offered(overlay) && !(onYeti() && overlay.byYeti));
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
