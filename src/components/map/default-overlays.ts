// The overlays of points every map offers in its layer panel: Data-Avalanche, the Nivose beacons, the ROMMA stations, the
// FlowCapt sensors and the FF Vol Libre beacons. The list is fixed; each is drawn by an icon overlay, which asks for its
// data when it is first shown. What is shown is kept by the Yetix store (its overlays of the map are stored with it)
import type { Component } from 'vue';

import type { OverlayChipLayer } from './OverlayChip.vue';
import { dataAvalancheGlyph, ffvlGlyph, letterGlyph } from './overlay-glyphs';

import DataAvalancheLayerContent from '@/components/yeti/map-layers/DataAvalancheLayerContent.vue';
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
  layer: OverlayChipLayer;
  // what the user can set once it is shown, behind its gear
  settings?: Component;
}

export const DEFAULT_OVERLAYS: DefaultOverlay[] = [
  {
    name: 'dataAvalanche',
    layer: { title: 'Data-Avalanche', glyph: dataAvalancheGlyph(DATA_AVALANCHE_COLOR) },
    settings: DataAvalancheLayerContent,
  },
  { name: 'nivoses', layer: { title: 'Nivose beacons', glyph: letterGlyph('N', NIVOSES_COLOR) } },
  { name: 'romma', layer: { title: 'ROMMA stations', glyph: letterGlyph('R', ROMMA_COLOR) } },
  { name: 'flowcapt', layer: { title: 'FlowCapt sensors', glyph: letterGlyph('F', FLOWCAPT_COLOR) } },
  { name: 'ffvl', layer: { title: 'FF Vol Libre', glyph: ffvlGlyph() } },
];

// whether each is shown, and the way to toggle it
export function useDefaultOverlayButtons() {
  const store = useYetixStore() as unknown as Record<string, unknown>;
  const capitalized = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);
  return DEFAULT_OVERLAYS.map(({ name, layer, settings }) => ({
    name,
    layer,
    settings,
    isShown: () => store['show' + capitalized(name)] as boolean,
    toggle: () => (store['setShow' + capitalized(name)] as (show: boolean) => void)(!store['show' + capitalized(name)]),
  }));
}

export { iconOverlays as defaultOverlays };
export type { Translate };
