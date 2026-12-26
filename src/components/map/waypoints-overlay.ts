// The "Waypoints" map overlay: every waypoint of the view, under the documents of the page, on the maps of the documents
// and of the lists. On /map, the waypoints are the page itself: its button shows or hides them, the page fetches them.
// Its on/off state is kept on this device for each type of page: on for /map, the pages of the waypoints and the form of
// a new one, where the places around matter, off elsewhere. The URL holds it (`waypoints=1` or `waypoints=0`) only when it differs from the
// default of the page: a link with it shows it so on its page, without changing what the device keeps.

import { getPreferences } from '@/js/vue-plugins/local-storage';

// the waypoints are shown from this zoom, at most this many (those of a view of a dense area fit). In OpenLayers zooms, as
// the other levels of the map: the one of MapLibre plus one
export const WAYPOINTS_MIN_ZOOM = 11;
export const WAYPOINTS_LIMIT = 500;

// the overlay is shown at the zoom of a MapLibre map
export const waypointsZoomedIn = (mapLibreZoom: number | null) =>
  mapLibreZoom !== null && Math.round(mapLibreZoom + 1) >= WAYPOINTS_MIN_ZOOM;

// The type of page a map is on, for its on/off state: /map, a route, a waypoint, the form of a new one, an outing,
// another document, or a list of a type of documents; and the maps that are not the map of a document: each keeps its own state, off by default
// (Yeti, the editor of a geometry, the partner outings, Itinevert, the trip planner, the stops nearby, the statistics
// of an outing)
export type WaypointsOverlayScope =
  | 'map'
  | 'route'
  | 'waypoint'
  | 'waypoint-add'
  | 'outing'
  | 'document'
  | 'yeti'
  | 'editor'
  | 'partner-outings'
  | 'itinevert'
  | 'trip-planner'
  | 'nearby-stops'
  | 'outing-statistics'
  | `list-${string}`;

const DOCUMENT_SCOPES: Record<string, WaypointsOverlayScope> = { r: 'route', w: 'waypoint', o: 'outing' };

/** The scope of the map of a document, from its type (its letter) */
export const documentOverlayScope = (type: string | undefined): WaypointsOverlayScope =>
  DOCUMENT_SCOPES[type ?? ''] ?? 'document';

/** The scope of the map of a list, from the type of its documents */
export const listOverlayScope = (documentType: string): WaypointsOverlayScope => `list-${documentType}`;

/**
 * Whether the documents of a map of this scope are results (/map, the lists): one alone is still a result, not the
 * document of a page. The maps of the stops have the document of their page among theirs
 */
export const isResultsScope = (scope: WaypointsOverlayScope | null) =>
  scope === 'map' || scope === 'itinevert' || scope === 'partner-outings' || !!scope?.startsWith('list-');

// on where the waypoints are the page (/map), or where the places around a document matter: on the form of a new
// waypoint, the one there already is seen
const DEFAULT_ON: WaypointsOverlayScope[] = ['map', 'waypoint', 'waypoint-add'];

export const defaultWaypointsOverlay = (scope: WaypointsOverlayScope) => DEFAULT_ON.includes(scope);

const preferences = () => getPreferences('DocumentMap');
const storageKey = (scope: WaypointsOverlayScope) => `waypointsOverlay.${scope}`;

/** The state kept on this device for a type of page, else its default */
export function storedWaypointsOverlay(scope: WaypointsOverlayScope): boolean {
  const stored = preferences();
  // what another tab stored since this one read it
  stored.reload();
  const value = stored.get(storageKey(scope));
  return typeof value === 'boolean' ? value : defaultWaypointsOverlay(scope);
}

/** A click on the button: kept for this type of page only */
export function storeWaypointsOverlay(scope: WaypointsOverlayScope, on: boolean) {
  try {
    preferences().set(storageKey(scope), on);
  } catch {
    // no storage (private window, full or blocked): the choice lasts as long as the page
  }
}

type WaypointRef = { document_id?: number; type?: string; waypoint_type?: string | null };

/**
 * The waypoints of the overlay to draw: not those the map already draws (the document of the page, its waypoints, the
 * results of a list of waypoints), whose markers win; nor the virtual ones, which are not places.
 */
export function overlayWaypoints<T extends WaypointRef>(waypoints: T[], drawn: Iterable<number>): T[] {
  const skipped = new Set(drawn);
  return waypoints.filter(
    (waypoint) =>
      waypoint.document_id !== undefined && !skipped.has(waypoint.document_id) && waypoint.waypoint_type !== 'virtual'
  );
}
