import type { FeatureCollection, Geometry } from 'geojson';

import { HttpClient } from '@/js/apis/http';
import config from '@/js/config';

// The avalanche bulletins of the c2c API, as CAAML v6 (the EAWS format): the French massifs (with what CAAML has no
// field for in customData.MeteoFrance), and the regions whose services publish CAAML (SLF, Euregio, AINEVA...).

// the languages of the API (others would be refused): a service answers English when it lacks the one asked
const API_LANGS = ['fr', 'it', 'de', 'en', 'es', 'ca', 'eu', 'sl', 'zh'];

// the language of the UI as the API names it (zh_CN is 'zh'), none for one it does not have
function apiLang(lang?: string): string | undefined {
  const code = lang === 'zh_CN' ? 'zh' : lang;
  return code && API_LANGS.includes(code) ? code : undefined;
}

export type DangerRatingValue = 'low' | 'moderate' | 'considerable' | 'high' | 'very_high' | 'no_snow' | 'no_rating';
export type ValidTimePeriod = 'all_day' | 'earlier' | 'later';
export type Elevation = { lowerBound?: string; upperBound?: string };
export type Texts = { highlights?: string; comment?: string };
export type ValidTime = { startTime: string; endTime: string };

export type DangerRating = {
  mainValue: DangerRatingValue;
  validTimePeriod?: ValidTimePeriod;
  elevation?: Elevation;
  aspects?: string[];
};

export type AvalancheProblem = {
  problemType: string;
  validTimePeriod?: ValidTimePeriod;
  elevation?: Elevation;
  aspects?: string[];
  comment?: string;
};

export type Tendency = Texts & {
  tendencyType?: 'decreasing' | 'steady' | 'increasing';
  validTime?: ValidTime;
  customData?: { MeteoFrance?: { maxDangerRating?: DangerRatingValue } };
};

export type SnowCover = {
  date?: string;
  limitNorth?: number;
  limitSouth?: number;
  levels?: { elevation: number; north?: number; south?: number }[];
};

export type NewSnow = {
  elevation?: number;
  days?: { date: string; min?: number; max?: number; precipitation?: number }[];
};

export type Wind = { direction?: string; speed?: number };

export type WeatherForecast = {
  time: string;
  wind?: Wind[];
  freezingLevel?: number;
  rainSnowLimit?: number;
};

export type MeteoFranceData = {
  headline?: string;
  maxDangerRating?: DangerRatingValue;
  elevationThreshold?: number;
  dangerComment?: string;
  avalancheProneLocation?: { aspects?: string[]; comment?: string };
  naturalAvalanches?: string;
  triggeredAvalanches?: string;
  snowCover?: SnowCover;
  newSnow?: NewSnow;
  weather?: { windElevations?: (number | null)[]; forecasts?: WeatherForecast[] };
  history?: { maxDangerRatings?: { date: string; value: DangerRatingValue }[] };
};

export type AvalancheBulletin = {
  bulletinID: string;
  lang?: string;
  publicationTime?: string;
  validTime?: ValidTime;
  unscheduled?: boolean;
  source?: { provider?: { name?: string; website?: string } };
  regions: { regionID: string; name?: string }[];
  highlights?: string;
  dangerRatings?: DangerRating[];
  avalancheProblems?: AvalancheProblem[];
  avalancheActivity?: Texts;
  snowpackStructure?: Texts;
  weatherForecast?: Texts;
  travelAdvisory?: Texts;
  weatherReview?: Texts;
  // a list, or one object (Slovakia)
  tendency?: Tendency[] | Tendency | null;
  // ALBINA.mainDate: the day the bulletin is valid for
  customData?: { ALBINA?: { mainDate?: string }; MeteoFrance?: MeteoFranceData };
};

export type AvalancheBulletins = { bulletins: AvalancheBulletin[] };

export type AvalancheTrend = 'decreasing' | 'steady' | 'increasing';

// the danger of a region for the day a bulletin is valid for: the summary the maps and the table of the conditions use
// (no bulletin text). The ratings are numbers, 1 (low) to 5 (very high), unlike the CAAML `mainValue` of a bulletin;
// null: no rating, which is not a low danger
export type AvalancheDanger = {
  max: number | null;
  low: number | null;
  high: number | null;
  // meters, or 'treeline'
  elevationBound: string | null;
  bands: { lower: string | null; upper: string | null; rating: number | null; period: string }[];
  // the evolution after this day, not since the day before
  trend: AvalancheTrend | null;
  problems: string[];
  aspects: string[];
  validEnd: string | null;
  // the same for the regions sharing a bulletin (it changes at each publication); null groups nothing
  groupId: string | null;
};

// the snow of a region on the day it fell or was measured: centimetres and meters, raw values with their elevation. A
// missing figure is null or left out, never 0
export type AvalancheSnow = {
  new: { elevation: number; min: number; max: number; forecast: boolean }[];
  depth: { elevation: number; north: number | null; south: number | null }[];
  // the lower limit of the continuous snow cover
  limit: { north: number | null; south: number | null } | null;
};

// one EAWS micro-region and one day. `date` does not mean the same for both: the day the bulletin is valid for (often
// tomorrow) for the danger, the day the snow fell for the snow. `danger` and `snow` are absent when not asked, null
// without data
export type AvalancheDay = {
  region: string;
  date: string;
  danger?: AvalancheDanger | null;
  snow?: AvalancheSnow | null;
};
export type AvalancheDays = { days: AvalancheDay[] };
export type AvalancheDangerDay = AvalancheDay & { danger: AvalancheDanger };

// one EAWS micro-region, without its polygon
export type AvalancheRegion = {
  id: string;
  name: string;
  country: string | null;
  // a point inside the region, [lon, lat]
  center: [number, number];
  // [west, south, east, north]
  bbox: [number, number, number, number];
  // null when no service we read covers the region; 'rating': only the danger
  service: { id: string; name: string; url: string | null; coverage: 'bulletin' | 'rating' } | null;
  hasPdf: boolean;
};

// one EAWS micro-region (GeoJSON properties, WGS84 polygon): what the map layer draws and bulletin-regions.ts
// intersects a route or an outing against. country/provider are null for a region with no service reading it yet.
export type AvalancheRegionProperties = {
  id: string;
  name?: string;
  country?: string | null;
  provider?: string | null;
  startDate?: string;
  endDate?: string;
};
export type AvalanchePolygons = FeatureCollection<Geometry, AvalancheRegionProperties>;

class AvalancheBulletinService {
  http: HttpClient;

  constructor() {
    this.http = new HttpClient({ baseURL: config.urls.api });
  }

  /**
   * The bulletins of an EAWS region (FR-03, CH-4231...) still valid ('latest'), or those of a day (YYYY-MM-DD, the day
   * they are valid for): none when the API has none
   */
  getBulletins(regionId: string, date = 'latest', lang?: string, signal?: AbortSignal) {
    const code = apiLang(lang);
    const params = { region: regionId, date, ...(code ? { lang: code } : {}) };
    return this.http
      .get<AvalancheBulletins>('/avalanche/bulletins', { params, signal })
      .then((response) => response.data.bulletins);
  }

  /** The official PDF of a French massif, through the API: the key of Météo-France stays on the server */
  pdfUrl(regionId: string) {
    return `${config.urls.api}/avalanche/bulletins/${regionId}/pdf`;
  }

  /**
   * The latest danger of every EAWS region, one row per region. The days differ between regions, and a row may be over
   * (`danger.validEnd`)
   */
  getLatestDays(signal?: AbortSignal) {
    return this.http
      .get<AvalancheDays>('/avalanche/days', { params: { date: 'latest' }, signal })
      .then((response) => response.data.days.filter((day): day is AvalancheDangerDay => !!day.danger));
  }

  /** The snow of every EAWS region that has some, from a day to another (YYYY-MM-DD, both included) */
  getSnowDays(from: string, to: string, signal?: AbortSignal) {
    return this.http
      .get<AvalancheDays>('/avalanche/days', { params: { from, to, include: 'snow' }, signal })
      .then((response) => response.data.days);
  }

  /** The EAWS micro-regions valid today, with or without a bulletin, without their polygons */
  getRegions(lang?: string, signal?: AbortSignal) {
    const code = apiLang(lang);
    const params = code ? { lang: code } : {};
    return this.http
      .get<{ regions: AvalancheRegion[] }>('/avalanche/regions', { params, signal })
      .then((response) => response.data.regions);
  }

  /**
   * The polygons of the EAWS micro-regions valid today, simplified, as GeoJSON (WGS84): drawn by the map layer, and
   * tested against a document's geometry by bulletin-regions.ts. Fetched for the whole of Europe rather than
   * bbox-per-move: the simplified set is small (~500 regions), so one request (cached by `avalanche-regions.ts`, one
   * ETag) is simpler and cheaper than refetching while panning.
   */
  getRegionPolygons(lang?: string, signal?: AbortSignal) {
    const code = apiLang(lang);
    const params = { simplified: 1, ...(code ? { lang: code } : {}) };
    return this.http
      .get<AvalanchePolygons>('/avalanche/regions/polygons', { params, signal })
      .then((response) => response.data);
  }
}

export default new AvalancheBulletinService();
