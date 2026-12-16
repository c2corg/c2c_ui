// What the owner of a C2cMap can add to it, without the map knowing the owner: layers at named places of its stack,
// handlers of the clicks and hovers, in an order (a lower priority first)
import type { Map as MapLibreMap, MapGeoJSONFeature, MapMouseEvent } from 'maplibre-gl';

// The places of the layer stack where an owner adds its layers (`map.addLayer(layer, anchors.lines)`), from the bottom:
// over the slopes and the protection areas; under the lines of the documents; under their markers; over everything
export const MAP_ANCHORS = ['overlays', 'lines', 'points', 'top'] as const;
export type MapAnchor = (typeof MAP_ANCHORS)[number];
// the id of the layer to add before, undefined for the top of the stack (what `addLayer` takes)
export type MapAnchors = Record<MapAnchor, string | undefined>;

// What the map gives its owner once its style is loaded (the `loaded` event). The style is made once and changed in place
// (the base layer, 2D and 3D, the slopes show and hide layers): the layers added then stay, at their anchor.
export interface MapLoaded {
  map: MapLibreMap;
  anchors: MapAnchors;
}

// The built-in priorities: the editor has the clicks first, then the 3D view, then the documents. An owner picks a number
// among them
export const POINTER_PRIORITY = { editor: 0, view3d: 10, documents: 100 } as const;

// A handler of the clicks and hovers of the map. They run in the order of their priority (the order they were added in,
// for the same one); the first that returns `true` has the event, the next ones do not see it.
export interface MapPointerHandler {
  priority: number;
  // the layers to look for under the pointer: their features, topmost first, are given to the handlers
  layers?: string[];
  onClick?: (event: MapMouseEvent, hits: MapGeoJSONFeature[]) => boolean | void;
  onHover?: (event: MapMouseEvent, hits: MapGeoJSONFeature[]) => boolean | void;
}

// the handlers in their order of running, and how to add one: it returns the function that removes it
export function pointerHandlers() {
  const handlers: MapPointerHandler[] = [];
  return {
    // a copy: a handler may remove itself while the event runs
    list: () => [...handlers],
    add(handler: MapPointerHandler) {
      // after the last one that has the same priority or a lower one
      let index = handlers.length;
      while (index > 0 && handlers[index - 1].priority > handler.priority) index--;
      handlers.splice(index, 0, handler);
      return () => {
        const at = handlers.indexOf(handler);
        if (at >= 0) handlers.splice(at, 1);
      };
    },
  };
}
