// Outings as GET /partner-outings answers them, for the specs of the page.
import type { PartnerOuting, PartnerRoute, PartnerSourceHealth, PartnerTrack } from '@/js/apis/partner-outings-service';

// a partner outing is one day: date_start and date_end follow `date`, unless given
export const partnerOuting = (overrides: Partial<PartnerOuting> = {}): PartnerOuting => {
  const date = overrides.date ?? '2026-02-14';
  return oneOuting({ date, date_start: date, date_end: date, ...overrides });
};

const oneOuting = (overrides: Partial<PartnerOuting>): PartnerOuting => ({
  type: 'o',
  id: 'gulliver:1',
  source: 'gulliver',
  url: 'https://gulliver.it/gita/1/',
  title: 'Monte Rosa',
  lang: 'it',
  date: '2026-02-14',
  date_start: '2026-02-14',
  date_end: '2026-02-14',
  author: { name: 'Marco' },
  activities: ['skitouring'],
  source_activity: null,
  rating: { ski_rating_min: null, ski_rating_max: null, raw: 'BS', system: 'cai' },
  steep: null,
  elevation_max: null,
  height_diff_up: null,
  orientations: [],
  snow: null,
  region: null,
  geometry: null,
  areas: [{ document_id: 14, area_type: 'range', title: 'Monte Rosa' }],
  credit: { site: 'Gulliver', site_url: 'https://gulliver.it' },
  gpx_url: null,
  ...overrides,
});

export const c2cOuting = (overrides: Partial<PartnerOuting> = {}): PartnerOuting =>
  partnerOuting({
    id: 'c2c:77',
    source: 'c2c',
    document_id: 77,
    url: null,
    title: 'Pointe de Chalune',
    lang: 'fr',
    author: { user_id: 5, name: 'Alice' },
    rating: { ski_rating_min: '2.1', ski_rating_max: '3.2', raw: null, system: 'c2c_ski' },
    areas: [{ document_id: 3, area_type: 'admin_limits', title: 'Haute-Savoie' }],
    credit: { site: 'camptocamp.org', site_url: 'https://www.camptocamp.org' },
    ...overrides,
  });

// a partner outing linked to the waypoint 37371 as its summit, the partner route `skitour:11` followed
export const linkedOuting = (overrides: Partial<PartnerOuting> = {}): PartnerOuting =>
  partnerOuting({
    id: 'skitour:100',
    source: 'skitour',
    url: 'https://skitour.fr/sorties/100',
    title: 'Grand Arc',
    credit: { site: 'Skitour', site_url: 'https://skitour.fr' },
    waypoints: [{ document_id: 37371, role: 'summit', position: 0 }],
    routes: [{ id: 'skitour:11', source: 'skitour', url: 'https://skitour.fr/topos/11', title: 'Versant Sud' }],
    ...overrides,
  });

// an item of GET /partner-routes, matching the c2c route 46393
export const partnerRoute = (overrides: Partial<PartnerRoute> = {}): PartnerRoute => ({
  id: 'skitour:11',
  source: 'skitour',
  url: 'https://skitour.fr/topos/11',
  title: 'Versant Sud',
  outing_count: 4,
  first_outing_date: '2026-01-10',
  last_outing_date: '2026-03-02',
  activities: ['skitouring'],
  elevation_max: null,
  height_diff_up: null,
  orientations: [],
  ski_rating_min: null,
  ski_rating_max: null,
  waypoints: [{ document_id: 37371, title: 'Grand Arc', role: 'summit', outing_count: 4 }],
  credit: { site: 'Skitour', site_url: 'https://skitour.fr' },
  match: { document_id: 46393, title: 'Grand Arc, versant sud', score: 0.9, method: 'title' },
  ...overrides,
});

export const sources: PartnerSourceHealth[] = [
  { source: 'gulliver', status: 'ok', last_success_at: '2026-02-14T09:00:00Z', site_name: 'Gulliver' },
  { source: 'skitour', status: 'down', last_success_at: null, site_name: 'Skitour' },
];

// the geometry of an outing as the API answers it: GeoJSON in EPSG:3857 (x, y in metres)
export const geometry = (quality = 'start', x = 700000, y = 5750000) => ({
  geom: JSON.stringify({ type: 'Point', coordinates: [x, y] }),
  quality,
});

// GET /partner-outings/{id}/track: a GeoJSON Feature in EPSG:4326
export const track = (
  properties: Partial<PartnerTrack['properties']> = {},
  geometry: PartnerTrack['geometry'] = {
    type: 'LineString',
    coordinates: [
      [7.86, 45.92],
      [7.87, 45.93],
    ],
  }
): PartnerTrack => ({
  type: 'Feature',
  geometry,
  properties: {
    source: 'gulliver',
    url: 'https://gulliver.it/gita/1/',
    gpx_url: 'https://www.gulliver.it/gpx/1.gpx',
    author: 'Marco',
    attribution: 'Marco on gulliver.it',
    licence: 'CC BY-SA 4.0',
    ...properties,
  },
});
