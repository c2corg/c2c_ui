import { asDocument } from './partner-outings-adapter';

import { HttpClient } from '@/js/apis/http';
import config from '@/js/config';
import { fromLonLat } from '@/js/geo/projection';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

// The outings of the partner sites (skitour.fr, gulliver.it...) harvested by the API, merged with those of c2c:
// GET /partner-outings and GET /partner-outings/sources.

export type PartnerOutingRating = {
  ski_rating_min: string | null;
  ski_rating_max: string | null;
  // the rating as the source writes it
  raw: string | null;
  // the scale of `raw`: 'c2c_ski' for the ski ratings of c2c, otherwise that of the source
  system: string | null;
};

export type PartnerOutingSnow = {
  line_m?: number | null;
  low_cm?: number | null;
  top_cm?: number | null;
};

// a c2c waypoint a partner outing passes by (the API resolves the matching: nothing is guessed on the UI side)
export type PartnerOutingWaypoint = {
  document_id: number;
  // 'summit', 'start', 'end' or 'hut'
  role: string;
  position: number;
};

// a route of the partner site an outing follows; `id` is '<source>:<id on the source>'
export type PartnerOutingRoute = {
  id: string;
  source: string;
  url: string | null;
  title: string | null;
};

// An item of GET /partner-outings: shaped as a c2c outing where the fields are the same (type, document_id, title,
// date_start, date_end, author, activities, geometry), the fields of the lists besides
export type PartnerOuting = {
  // an outing
  type: 'o';
  // '<source>:<id on the source>', 'c2c:<document_id>' for the outings of c2c
  id: string;
  // name of a source of the registry, or 'c2c'
  source: string;
  // the outings of c2c only: a partner outing is no document
  document_id?: number;
  // the page on the partner site; null for the outings of c2c (the UI routes to the outing)
  url: string | null;
  title: string;
  lang: string | null;
  // YYYY-MM-DD: the last day (date_end), by which the lists group the outings
  date: string;
  date_start: string;
  date_end: string;
  // a c2c user for the outings of c2c; a name on its site for a partner outing
  author: { name: string; user_id?: number } | null;
  activities: string[];
  // the activity as the source names it, when it maps to none of ours
  source_activity: string | null;
  rating: PartnerOutingRating | null;
  steep: boolean | null;
  elevation_max: number | null;
  height_diff_up: number | null;
  orientations: string[];
  // the snow cover reported by the source (snow line and depths, in m and cm), when it gives one
  snow: PartnerOutingSnow | null;
  region: string | null;
  // `geom` is a GeoJSON string in EPSG:3857; `quality` tells how precise the location is ('summit' is the best)
  geometry: { geom: string; quality: string } | null;
  areas: { document_id: number; area_type: string; title: string }[];
  credit: { site: string; site_url: string };
  // the outings of c2c only: their conditions (markdown), cut to 500 characters by the API with "…", null when none
  conditions?: string | null;
  // a public GPX file of the track (gulliver.it gives some); absent from the answers of an API that predates it
  gpx_url?: string | null;
  // the API stores a track of the outing: GET /partner-outings/{id}/track; absent from an API that predates it
  has_track?: boolean;
  // the c2c waypoints the outing passes by, and the routes of its site it follows; absent from an API that predates
  // them, and empty for the outings of c2c
  waypoints?: PartnerOutingWaypoint[];
  routes?: PartnerOutingRoute[];
};

// An item of GET /partner-routes: the outings of a partner site that follow one route there, as the API groups them
export type PartnerRoute = {
  // '<source>:<id on the source>'
  id: string;
  source: string;
  url: string | null;
  title: string | null;
  // the outings read in the window asked
  outing_count: number;
  first_outing_date: string;
  last_outing_date: string;
  activities: string[];
  elevation_max: number | null;
  height_diff_up: number | null;
  orientations: string[];
  // the c2c ski ratings of the route ("2.3"), a range when they differ
  ski_rating_min: string | null;
  ski_rating_max: string | null;
  // the c2c waypoints of the outings, the summits first
  waypoints: { document_id: number; title: string | null; role: string; outing_count: number }[];
  credit: { site: string; site_url: string };
  // the c2c route the API is sure it is, null otherwise
  match: { document_id: number; title: string | null; score: number; method: string } | null;
};

export type PartnerRoutesAnswer = {
  total: number;
  items: PartnerRoute[];
};

export type PartnerRoutesQuery = {
  // a c2c waypoint, or a c2c route (not both)
  w?: number;
  r?: number;
  // 'YYYY-MM-DD,YYYY-MM-DD'; the API has no default window
  date?: string;
  limit?: number;
  // the language of the titles of c2c
  pl?: string;
};

// GET /partner-outings/{id}/track: the track a source published, shown as it is with its attribution
export type PartnerTrack = {
  type: 'Feature';
  // in EPSG:4326
  geometry: { type: 'LineString'; coordinates: number[][] } | { type: 'MultiLineString'; coordinates: number[][][] };
  properties: {
    source: string;
    url: string | null;
    gpx_url: string | null;
    author: string | null;
    attribution: string | null;
    licence: string | null;
  };
};

export type PartnerSourceHealth = {
  source: string;
  status: string;
  last_success_at: string | null;
  // only in GET /partner-outings/sources
  site_name?: string;
  site_url?: string;
  status_detail?: string | null;
  last_run_at?: string | null;
  last_fetched?: number | null;
  // the items left out by the last run, by reason (e.g. {too_old: 1})
  last_skipped?: Record<string, number> | null;
};

export type PartnerOutingsAnswer = {
  total: number;
  items: PartnerOuting[];
  sources: PartnerSourceHealth[];
};

export type PartnerOutingsQuery = {
  // area ids
  a?: number[];
  // activities
  act?: string[];
  // the outings located in this extent: [xmin, ymin, xmax, ymax] in EPSG:3857 (those without a location are left out)
  bbox?: number[];
  // only the steep outings (`steep=true`); left out, the steep and the others
  steep?: boolean;
  // 'YYYY-MM-DD' or 'start,end'; the API defaults to the last 14 days
  date?: string;
  // names of sources, 'c2c' included; the API defaults to all (without 'c2c' it skips the c2c outings altogether)
  sources?: string[];
  // the outings linked to this c2c waypoint (any role), and the c2c outings of its routes; `date` may span 366 days
  w?: number;
  // the outings located in this EAWS avalanche region (FR-14): those without a location are left out
  region?: string;
  limit?: number;
  offset?: number;
  // the language of the titles of c2c and of the area names
  pl?: string;
};

export { isOtherSite } from '@/js/partner-sources';
export { asDocument } from './partner-outings-adapter';

/**
 * The track of a partner outing as a line of the same document (same id: under the pointer, it is the outing). The
 * track comes in longitude, latitude; the documents are in EPSG:3857.
 */
export function trackDocument(outing: PartnerOuting, track: PartnerTrack): C2cDocument {
  const toMercator = (line: number[][]) => line.map(([lon, lat]) => fromLonLat([lon, lat]));
  const geometry =
    track.geometry.type === 'LineString'
      ? { type: 'LineString', coordinates: toMercator(track.geometry.coordinates) }
      : { type: 'MultiLineString', coordinates: track.geometry.coordinates.map(toMercator) };
  return { ...asDocument(outing), geometry: { geom_detail: JSON.stringify(geometry) } };
}

class PartnerOutingsService {
  http: HttpClient;

  constructor() {
    this.http = new HttpClient({ baseURL: config.urls.api });
  }

  /** The query parameters of the API: arrays comma separated, the empty ones left out */
  params(query: PartnerOutingsQuery) {
    const params: Record<string, string | number> = {};
    const lists = { a: query.a, act: query.act, sources: query.sources };
    for (const [name, list] of Object.entries(lists)) {
      if (list?.length) {
        params[name] = list.join(',');
      }
    }
    if (query.bbox?.length === 4) {
      params.bbox = query.bbox.join(',');
    }
    if (query.steep !== undefined) {
      params.steep = String(query.steep);
    }
    if (query.w !== undefined) {
      params.w = query.w;
    }
    if (query.region) {
      params.region = query.region;
    }
    if (query.date) {
      params.date = query.date;
    }
    if (query.pl) {
      params.pl = query.pl;
    }
    if (query.limit !== undefined) {
      params.limit = query.limit;
    }
    if (query.offset !== undefined) {
      params.offset = query.offset;
    }
    return params;
  }

  getAll(query: PartnerOutingsQuery = {}, signal?: AbortSignal) {
    return this.http
      .get<PartnerOutingsAnswer>('/partner-outings', { params: this.params(query), signal })
      .then((response) => response.data);
  }

  /** The partner routes of a c2c waypoint or route (`w` or `r`), grouped and matched to the c2c routes by the API */
  getRoutes(query: PartnerRoutesQuery, signal?: AbortSignal) {
    const params: Record<string, string | number> = {};
    if (query.w !== undefined) {
      params.w = query.w;
    }
    if (query.r !== undefined) {
      params.r = query.r;
    }
    if (query.date) {
      params.date = query.date;
    }
    if (query.pl) {
      params.pl = query.pl;
    }
    if (query.limit !== undefined) {
      params.limit = query.limit;
    }
    return this.http.get<PartnerRoutesAnswer>('/partner-routes', { params, signal }).then((response) => response.data);
  }

  /** The track of an outing (its `id`, '<source>:<id on the source>'); the API answers 404 when it has none */
  getTrack(id: string, signal?: AbortSignal) {
    return this.http
      .get<PartnerTrack>(`/partner-outings/${encodeURIComponent(id)}/track`, { signal })
      .then((response) => response.data);
  }

  getSources(signal?: AbortSignal) {
    return this.http
      .get<{ sources: PartnerSourceHealth[] }>('/partner-outings/sources', { signal })
      .then((response) => response.data.sources);
  }
}

export default new PartnerOutingsService();
