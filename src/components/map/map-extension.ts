// What the owner of a C2cMap can add to it, without the map knowing the owner: layers at named places of its stack,
// handlers of the clicks and hovers, in an order (a lower priority first)
import type { Map as MapLibreMap, MapGeoJSONFeature, MapMouseEvent } from 'maplibre-gl';
import type { Component } from 'vue';

// The sheet of the documents of C2cMap, for the card of what is clicked (a station, the region of a bulletin, a sensitive
// area, the airspaces): one at a time, closed by any click in the map, Escape or its button. The component is a
// DocumentSheet with the class `map-document-sheet` and a `close` event; after a tap (the event of the click), the click a
// phone sends does not follow its links. A click with Shift opens nothing in place of the ski routes selected. Opened
// again by its owner without an event, it only takes the new props.
export interface OverlaySheet {
  open(
    component: Component,
    props: Record<string, unknown>,
    event?: MapMouseEvent,
    options?: {
      // what close() and isOpen() know it by, the component when absent
      owner?: SheetOwner;
      // a ski route found under the same click takes its place
      underRoutes?: boolean;
    }
  ): void;
  // takes away the card of that owner only, not that of another
  close(owner: SheetOwner): void;
  isOpen(owner: SheetOwner): boolean;
}
export type SheetOwner = Component | symbol;

// Empty layers at the top of the style, so that what is added later keeps its place. The names of CampTopo go between the
// first two, over the lines and markers; under the third, what they must not hide (OVER_NAMES). The points of the track
// editor, added last, are over all of them
export const NAMES_FLOOR = 'names-floor';
export const NAMES_CEILING = 'names-ceiling';
export const OVER_NAMES_CEILING = 'over-names-ceiling';
// in the metadata of a layer: over the names while CampTopo is shown, in its own place on the other maps
export const OVER_NAMES = 'c2c:over-names';

// The places of the layer stack where an owner adds its layers (`map.addLayer(layer, anchors.lines)`), from the bottom:
// over the slopes and the protection areas; under the lines of the documents; under their markers; over everything but the
// names of CampTopo
export const MAP_ANCHORS = ['overlays', 'lines', 'points', 'top'] as const;
export type MapAnchor = (typeof MAP_ANCHORS)[number];
// the id of the layer to add before, undefined for the top of the stack (what `addLayer` takes)
export type MapAnchors = Record<MapAnchor, string | undefined>;

// What an overlay asks of the map it is on
export interface MapContext {
  // whether the map offers Data-Avalanche, the weather stations, the avalanche bulletins and the ski routes (reactive)
  snowOverlays(): boolean;
  // whether the map offers the airspaces of openAIP: paragliding, the outings, /map (reactive)
  airspacesOverlay(): boolean;
  // whether the map offers the public transport lines and stops: the same maps, where their tiles are served (reactive)
  transportOverlay(): boolean;
  // whether ski routes can be selected on it (reactive)
  skiRoutesSelectable(): boolean;
  // grows with each click without Shift and each sheet opened: what was asked before is no longer wanted
  resetCount(): number;
  // whether a click there is for a document or a track, which wins over what an overlay has under it
  hasDocumentAt(event: MapMouseEvent): boolean;
}

// What the map gives its owner once its style is loaded (the `loaded` event). The style is made once and changed in place
// (the base layer, 2D and 3D, the slopes show and hide layers): the layers added then stay, at their anchor.
export interface MapLoaded {
  map: MapLibreMap;
  anchors: MapAnchors;
  // the sheet of the map, for the cards of its overlays and of its owner's
  sheet: OverlaySheet;
  // for the overlays of the owner
  context: MapContext;
}

// The built-in priorities: the editor has the clicks first, then the 3D view, then the documents; on the CampTopo map, its
// points come just before the documents and its lines just after, both leaving a document or a track its click. An owner
// picks a number among them
export const POINTER_PRIORITY = {
  editor: 0,
  view3d: 10,
  campTopoPoints: 51,
  documents: 100,
  campTopoLines: 105,
} as const;

// The sections of the layer panel: what its owner puts in the `layer-sections` slot, the base maps, the slopes, the
// overlays and, in 3D, the terrain. The panel shows them in this order unless its owner gives another (`layerSections`)
export const LAYER_PANEL_SECTIONS = ['owner', 'basemaps', 'slopes', 'overlays', 'terrain'] as const;
export type LayerPanelSection = (typeof LAYER_PANEL_SECTIONS)[number];

// the order asked for, with each section once; those it leaves out come after, in the order above
export function layerPanelOrder(asked: readonly LayerPanelSection[]): LayerPanelSection[] {
  const known = asked.filter((section, at) => LAYER_PANEL_SECTIONS.includes(section) && asked.indexOf(section) === at);
  return [...known, ...LAYER_PANEL_SECTIONS.filter((section) => !known.includes(section))];
}

// A handler of the clicks and hovers of the map. They run in the order of their priority (the order they were added in,
// for the same one); the first that returns `true` has the event, the next ones do not see it.
export interface MapPointerHandler {
  priority: number;
  // the layers to look for under the pointer: their features, topmost first, are given to the handlers
  layers?: string[];
  onClick?: (event: MapMouseEvent, hits: MapGeoJSONFeature[]) => boolean | void;
  // The hover owner also receives no hits when the pointer leaves the map or the handler is removed.
  onHover?: (event: MapMouseEvent, hits: MapGeoJSONFeature[]) => boolean | void;
  // `true` while it takes every click: the map then offers nothing of its own under the pointer to those after it
  takesAllClicks?: () => boolean;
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
