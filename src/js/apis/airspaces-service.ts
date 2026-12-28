// The airspaces over a box, from the API (GET /airspaces, c2corg/v6_api#3095): for the notice of those a paragliding
// document crosses (AirspacesNotice.vue), asked as the sensitive areas of Biodiv'Sports are. The API answers a box of
// 3 degrees at most: a wider one is asked in parts, each airspace kept once
import type { MultiPolygon } from 'geojson';

import type { AirspaceProperties } from '@/components/map/airspaces';
import { HttpClient } from '@/js/apis/http';
import config from '@/js/config';

// an airspace of the answer (WGS84), with the properties of the tiles
export interface AirspaceFeature {
  type: 'Feature';
  id?: string;
  geometry: MultiPolygon;
  properties: AirspaceProperties;
}
type Extent = [number, number, number, number];

// the widest box the API answers, in degrees
export const MAX_SPAN = 3;
// a bound: 9 parts are a box of 9 degrees, far more than a flight; a wider one (a document across a continent) is not
// asked
export const MAX_PARTS = 9;

/** The box cut in parts of MAX_SPAN degrees at most, wide and high; none when it would take more than MAX_PARTS. */
export function splitExtent([west, south, east, north]: Extent): Extent[] {
  const columns = Math.max(1, Math.ceil((east - west) / MAX_SPAN));
  const rows = Math.max(1, Math.ceil((north - south) / MAX_SPAN));
  if (columns * rows > MAX_PARTS) return [];
  const width = (east - west) / columns;
  const height = (north - south) / rows;
  const parts: Extent[] = [];
  for (let column = 0; column < columns; column++) {
    const left = west + column * width;
    for (let row = 0; row < rows; row++) {
      const bottom = south + row * height;
      parts.push([left, bottom, left + width, bottom + height]);
    }
  }
  return parts;
}

class AirspacesService {
  http: HttpClient;

  constructor() {
    this.http = new HttpClient({ baseURL: config.urls.api });
  }

  /** The airspaces over a box (longitude, latitude), each once. */
  async fetchAirspaces(extent: Extent): Promise<AirspaceFeature[]> {
    const answers = await Promise.all(
      splitExtent(extent).map((part) =>
        this.http.get<{ features?: AirspaceFeature[] }>('/airspaces', { params: { bbox: part.join(',') } })
      )
    );
    const byId = new Map<string, AirspaceFeature>();
    for (const answer of answers) {
      for (const feature of answer.data?.features ?? []) {
        const id = feature.properties?.openaip_id;
        if (id && !byId.has(id)) byId.set(id, feature);
      }
    }
    return [...byId.values()];
  }
}

export default new AirspacesService();
