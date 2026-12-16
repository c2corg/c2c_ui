// What Yeti draws on the shared map (C2cMap): each overlay is a plain TS module, given the map and the anchors of its
// layer stack once the style is loaded (`loaded`, map-extension.ts). It reads what it needs from the Yetix store (what is
// shown, the data), never keeps map objects in it, and takes all it added away in remove()
import type { Map as MapLibreMap } from 'maplibre-gl';
import { effectScope, type EffectScope } from 'vue';

import type { MapAnchors, MapPointerHandler } from '@/components/map/map-extension';
import type { OverlayPopup } from '@/components/map/overlay-popup';

// the $gettext of the app, given by the component that builds the overlays
export type Translate = (text: string, context?: string) => string;

// What the page gives the overlays besides the map: the chain of the clicks and hovers of C2cMap, a popup, and the credits
// of the data they show (an empty list takes the ones of the owner away)
export interface OverlayHost {
  addPointerHandler(handler: MapPointerHandler): () => void;
  popup: OverlayPopup;
  setAttributions(owner: string, credits: string[]): void;
}

export interface YetiOverlay {
  add(map: MapLibreMap, anchors: MapAnchors, host: OverlayHost): void;
  remove(): void;
}

// The base of an overlay: a Vue effect scope for its watchers (stopped in remove()), the ids it added, and the way to
// take them away
export function overlayScope() {
  let scope: EffectScope | null = null;
  let current: MapLibreMap | null = null;
  const layers: string[] = [];
  const sources: string[] = [];
  const cleanups: (() => void)[] = [];

  return {
    // runs `setup` in the scope of the overlay: its watchers stop with it
    start(map: MapLibreMap, setup: () => void) {
      current = map;
      scope = effectScope();
      scope.run(setup);
    },
    // a cleanup, run first when the overlay goes: a handler removed, a request cancelled
    onRemove(cleanup: () => void) {
      cleanups.push(cleanup);
    },
    // a handler of the clicks and hovers of the map, removed with the overlay
    addHandler(host: OverlayHost, handler: MapPointerHandler) {
      cleanups.push(host.addPointerHandler(handler));
    },
    addSource(map: MapLibreMap, id: string, source: Parameters<MapLibreMap['addSource']>[1]) {
      map.addSource(id, source);
      sources.push(id);
    },
    addLayer(map: MapLibreMap, layer: Parameters<MapLibreMap['addLayer']>[0], before?: string) {
      map.addLayer(layer, before);
      layers.push(layer.id);
    },
    stop() {
      scope?.stop();
      scope = null;
      cleanups.splice(0).forEach((cleanup) => cleanup());
      const map = current;
      current = null;
      if (!map) return;
      // the map may be gone with its page
      try {
        layers.splice(0).forEach((id) => map.getLayer(id) && map.removeLayer(id));
        sources.splice(0).forEach((id) => map.getSource(id) && map.removeSource(id));
      } catch {
        layers.length = 0;
        sources.length = 0;
      }
    },
  };
}

export const visibility = (visible: boolean) => (visible ? 'visible' : 'none');

// The overlays of Yeti that are its own, with a button at the first places of the selector of the store (the bulletins, the
// winter routes, the protected areas): the panel of Yeti lists them. The overlays of icons come after them, with the
// buttons of the panel of every map
export const OWN_OVERLAYS_COUNT = 3;
