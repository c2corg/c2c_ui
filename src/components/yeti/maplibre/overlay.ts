// What is drawn over the shared map (C2cMap), by Yeti and by the map itself: each overlay is a plain TS module, given the
// map and the anchors of its layer stack once the style is loaded (`loaded`, map-extension.ts). It reads what it needs
// from the Yetix store (what is shown, the data), never keeps map objects in it, and takes all it added away in remove()
import type { Map as MapLibreMap, MapMouseEvent } from 'maplibre-gl';
import { effectScope, type Component, type EffectScope } from 'vue';

import type { MapAnchors, MapContext, MapPointerHandler } from '@/components/map/map-extension';
import type { OverlayPopup } from '@/components/map/overlay-popup';
import type { SelectedBulletin } from '@/components/yeti/yetix-types';

// the $gettext of the app, given by the component that builds the overlays
export type Translate = (text: string, context?: string) => string;

// What the page gives the overlays besides the map: what they ask of it (MapContext), the chain of the clicks and hovers
// of C2cMap, a popup, the sheet of the map, the credits of the data they show (an empty list takes the ones of the owner
// away), and where the detail of a bulletin goes
export interface OverlayHost extends MapContext {
  addPointerHandler(handler: MapPointerHandler): () => void;
  popup: OverlayPopup;
  sheet: OverlaySheet;
  setAttributions(owner: string, credits: string[]): void;
  openBulletin(bulletin: SelectedBulletin): void;
}

// The sheet of the documents of C2cMap, for a card that hides neither what was clicked nor the map (a sensitive area,
// the airspaces): one at a time, closed by any click in the map, Escape or its button. The component is a
// DocumentSheet with a `close` event; after a tap (the event of the click), the click a phone sends does not follow its
// links. close() takes away the card of that component only, not that of another
export interface OverlaySheet {
  open(component: Component, props: Record<string, unknown>, event: MapMouseEvent): void;
  close(component: Component): void;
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
