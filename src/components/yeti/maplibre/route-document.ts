// A route of Camptocamp (/yeti/1234) as the route of Yeti: its detailed geometry if it has one, else the map shows its
// place, from far enough for the form to be usable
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

export type LoadedRoute = { lines: ReturnType<typeof routeLinesOf>; title: string };

/**
 * Loads the route, frames it on the map and gives its lines and title (the page puts them in the store). `minimumZoom`
 * is the zoom a route without detail is shown at, in MapLibre's zoom
 */
export async function loadRouteDocument(
  map: MapLibreMap,
  id: number,
  language: string,
  getTitle: (document: C2cDocument) => string,
  minimumZoom: number
): Promise<LoadedRoute> {
  const response = (await (c2c.route as DocumentService).getCooked(id, language)) as { data: C2cDocument };
  const { geom, geom_detail } = response.data.geometry as { geom: string; geom_detail?: string | null };
  const title = getTitle(response.data);
  if (geom_detail) {
    const lines = routeLinesOf(geometryToLonLat(JSON.parse(geom_detail)));
    const bounds = routeBounds(lines);
    if (bounds) map.fitBounds(bounds, { padding: 50, maxZoom: 17, animate: false });
    return { lines, title };
  }
  const bounds = boundsOf(geometryToLonLat(JSON.parse(geom)));
  if (bounds) {
    map.fitBounds(bounds, { animate: false });
    map.setZoom(minimumZoom);
  }
  return { lines: [], title };
}
