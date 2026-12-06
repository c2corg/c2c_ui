// The "Waypoints" map overlay: every waypoint of the view, under the documents of the page, on the maps of the documents
// and of the lists (the page of /map shows them all already: it is the page itself). Its on/off state is kept on this
// device for each type of page: on for the pages of the routes and of the waypoints, where the places around matter,
// off elsewhere. A link with `overlays=…,waypoint` shows it on its page, without changing what the device keeps.

import { getPreferences } from '@/js/vue-plugins/local-storage';

// the waypoints are shown from this zoom, at most this many (those of a view of a dense area fit). In OpenLayers zooms, as
// the other levels of the map: the one of MapLibre plus one
export const WAYPOINTS_MIN_ZOOM = 11;
export const WAYPOINTS_LIMIT = 500;

// the id of the overlay in the URL, next to those of the density overlays (outing, route)
export const WAYPOINTS_OVERLAY = 'waypoint' as const;

// the overlay is shown at the zoom of a MapLibre map
export const waypointsZoomedIn = (mapLibreZoom: number | null) =>
  mapLibreZoom !== null && Math.round(mapLibreZoom + 1) >= WAYPOINTS_MIN_ZOOM;

// The type of page a map is on, for its on/off state: a route, a waypoint, an outing, another document, or a list of a
// type of documents
export type WaypointsOverlayScope = 'route' | 'waypoint' | 'outing' | 'document' | `list-${string}`;

const DOCUMENT_SCOPES: Record<string, WaypointsOverlayScope> = { r: 'route', w: 'waypoint', o: 'outing' };

/** The scope of the map of a document, from its type (its letter) */
export const documentOverlayScope = (type: string | undefined): WaypointsOverlayScope =>
  DOCUMENT_SCOPES[type ?? ''] ?? 'document';

/** The scope of the map of a list, from the type of its documents */
export const listOverlayScope = (documentType: string): WaypointsOverlayScope => `list-${documentType}`;

// on where the places around a document matter
const DEFAULT_ON: WaypointsOverlayScope[] = ['route', 'waypoint'];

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
