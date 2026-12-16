// The overlays of points every map offers in its layer panel: Data-Avalanche, the Nivose beacons, the ROMMA stations, the
// FlowCapt sensors and the FF Vol Libre beacons. The list is fixed; each is drawn by an icon overlay, which asks for its
// data when it is first shown. What is shown is kept by the Yetix store (its overlays of the map are stored with it)
import type { Component } from 'vue';

import type { OverlayChipLayer } from './OverlayChip.vue';
import type { PointOverlayId } from './map-url-state';
import { dataAvalancheGlyph, ffvlGlyph, letterGlyph } from './overlay-glyphs';

import DataAvalancheLayerContent from '@/components/yeti/layers/DataAvalancheLayerContent.vue';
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
  name: IconOverlayName;
  // in the URL (map-url-state.ts)
  id: PointOverlayId;
  layer: OverlayChipLayer;
  // what the user can set once it is shown, behind its gear
  settings?: Component;
}

export const DEFAULT_OVERLAYS: DefaultOverlay[] = [
  {
    name: 'dataAvalanche',
    id: 'data-avalanche',
    layer: { title: 'Data-Avalanche', glyph: dataAvalancheGlyph(DATA_AVALANCHE_COLOR) },
    settings: DataAvalancheLayerContent,
  },
  { name: 'nivoses', id: 'nivoses', layer: { title: 'Nivose beacons', glyph: letterGlyph('N', NIVOSES_COLOR) } },
  { name: 'romma', id: 'romma', layer: { title: 'ROMMA stations', glyph: letterGlyph('R', ROMMA_COLOR) } },
  { name: 'flowcapt', id: 'flowcapt', layer: { title: 'FlowCapt sensors', glyph: letterGlyph('F', FLOWCAPT_COLOR) } },
  { name: 'ffvl', id: 'ffvl', layer: { title: 'FF Vol Libre', glyph: ffvlGlyph() } },
];

// whether each is shown, and the way to toggle it; and which are shown, as the ids of the URL
export function useDefaultOverlayButtons() {
  const store = useYetixStore() as unknown as Record<string, unknown>;
  const capitalized = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);
  const isShown = (name: string) => store['show' + capitalized(name)] as boolean;
  const setShown = (name: string, show: boolean, persist: boolean) =>
    (store['setShow' + capitalized(name)] as (show: boolean, persist: boolean) => void)(show, persist);
  return {
    buttons: DEFAULT_OVERLAYS.map(({ name, layer, settings }) => ({
      name,
      layer,
      settings,
      isShown: () => isShown(name),
      toggle: () => setShown(name, !isShown(name), true),
    })),
    // the ids of those shown, in the order of the list
    shownIds: () => DEFAULT_OVERLAYS.filter(({ name }) => isShown(name)).map(({ id }) => id),
    // a link shows these and hides the others without changing the saved preferences
    showOnly(ids: readonly PointOverlayId[]) {
      for (const { name, id } of DEFAULT_OVERLAYS) {
        const show = ids.includes(id);
        if (isShown(name) !== show) setShown(name, show, false);
      }
    },
  };
}

export { iconOverlays as defaultOverlays };
export type { Translate };
