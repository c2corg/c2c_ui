// A route of Camptocamp (/yeti/1234) as the route of Yeti: its detailed geometry if it has one, else the map shows its
// place, from far enough for the form to be usable. Fetching it and framing it are two steps: the route may be replaced
// (a GPS file dropped) while it is asked
import type { Map as MapLibreMap } from 'maplibre-gl';

import { routeBounds, routeLinesOf } from './route-edit';

import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import { geometryToLonLat } from '@/js/geo/projection';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

type Geometry = { type: string; coordinates: unknown };

// west, south, east, north of the positions of a geometry
function boundsOf(geometry: Geometry) {
  const positions: number[][] = [];
  const walk = (value: unknown) => {
    if (Array.isArray(value) && typeof value[0] === 'number') positions.push(value as number[]);
    else if (Array.isArray(value)) value.forEach(walk);
  };
  walk(geometry.coordinates);
  return routeBounds([positions]);
}

// west, south, east, north, in degrees
export type RouteFrame = [number, number, number, number];

export type RouteDocument = {
  // empty for a route without detailed geometry: its place only is known
  lines: ReturnType<typeof routeLinesOf>;
  title: string;
  // what the map shows of it: the route, or the place of a route without detail
  bounds: RouteFrame | null;
};

/**
 * Asks for the route and gives its lines, its title and its frame. It does not touch the map: the page does, once it
 * knows the route is still the one it wants (`frameRouteDocument`)
 */
export async function fetchRouteDocument(
  id: number,
  language: string,
  getTitle: (document: C2cDocument) => string
): Promise<RouteDocument> {
  const response = (await (c2c.route as DocumentService).getCooked(id, language)) as { data: C2cDocument };
  const { geom, geom_detail } = response.data.geometry as { geom: string; geom_detail?: string | null };
  const title = getTitle(response.data);
  if (geom_detail) {
    const lines = routeLinesOf(geometryToLonLat(JSON.parse(geom_detail)));
    return { lines, title, bounds: routeBounds(lines) };
  }
  return { lines: [], title, bounds: boundsOf(geometryToLonLat(JSON.parse(geom))) };
}

/** Frames the route on the map. `minimumZoom` is the zoom a route without detail is shown at, in MapLibre's zoom */
export function frameRouteDocument(map: MapLibreMap, { lines, bounds }: RouteDocument, minimumZoom: number) {
  if (!bounds) return;
  // kept turned as it is
  const bearing = map.getBearing();
  if (lines.length) {
    map.fitBounds(bounds, { padding: 50, maxZoom: 17, animate: false, bearing });
  } else {
    map.fitBounds(bounds, { animate: false, bearing });
    map.setZoom(minimumZoom);
  }
}
