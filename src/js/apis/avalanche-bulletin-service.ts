import type { FeatureCollection, Geometry } from 'geojson';

import { HttpClient, isHttpError } from '@/js/apis/http';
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
  tendency?: Tendency[];
  // ALBINA.mainDate: the day the bulletin is valid for
  customData?: { ALBINA?: { mainDate?: string }; MeteoFrance?: MeteoFranceData };
};

export type AvalancheBulletins = { bulletins: AvalancheBulletin[] };

// one row per EAWS micro-region, for a day: the summary the map layer colours regions with (no bulletin text). The
// ratings are numbers, 1 (low) to 5 (very high), unlike the CAAML `mainValue` of a bulletin; null: no rating (a region
// with no distinct one). groupId: regions sharing the exact same bulletin (a hover/stroke hint, never a merge)
export type RegionRating = {
  regionId: string;
  mainDate: string;
  maxRating?: number | null;
  ratingLow?: number | null;
  ratingHigh?: number | null;
  elevationBound?: string | null;
  problems?: string[];
  aspects?: string[];
  validEnd?: string | null;
  groupId?: string | null;
};
export type RegionRatings = { regions: RegionRating[] };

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
export type AvalancheRegions = FeatureCollection<Geometry, AvalancheRegionProperties>;

export type AvalancheServiceCoverage = 'bulletin' | 'rating' | 'none';
// an EAWS service (SLF, AINEVA...): the regions it covers, and coverage (full CAAML, danger-only, or not read)
export type AvalancheService = {
  id: string;
  name: string;
  coverage: AvalancheServiceCoverage;
  // the official page(s) of the service, by language when the service gives several
  urls?: Record<string, string>;
  regions: string[];
};
export type AvalancheServices = { services: AvalancheService[] };

class AvalancheBulletinService {
  http: HttpClient;

  constructor() {
    this.http = new HttpClient({ baseURL: config.urls.api });
  }

  /** The last bulletins published for an EAWS region (FR-03, CH-4231...): none out of season */
  getLatestBulletins(regionId: string, lang?: string, signal?: AbortSignal) {
    const code = apiLang(lang);
    const params = code ? { lang: code } : {};
    return this.http
      .get<AvalancheBulletins>(`/avalanche-bulletins/regions/${regionId}/latest`, { params, signal })
      .then((response) => response.data.bulletins);
  }

  /**
   * The bulletins of an EAWS region for a day (YYYY-MM-DD, the day they are valid for): none when the API has nothing
   * stored for it (404)
   */
  getBulletinsOfDay(regionId: string, day: string, lang?: string, signal?: AbortSignal) {
    const code = apiLang(lang);
    const params = code ? { lang: code } : {};
    return this.http
      .get<AvalancheBulletins>(`/avalanche-bulletins/regions/${regionId}/${day}`, { params, signal })
      .then((response) => response.data.bulletins)
      .catch((error: unknown) => {
        if (isHttpError(error) && error.response?.status === 404) return [];
        throw error;
      });
  }

  /** The official PDF of a French massif, through the API: the key of Météo-France stays on the server */
  pdfUrl(regionId: string) {
    return `${config.urls.api}/avalanche-bulletins/regions/${regionId}/latest/pdf`;
  }

  /** The danger summary of every EAWS region with a current rating: what the map layer colours itself with */
  getLatestRatings(signal?: AbortSignal) {
    return this.http
      .get<RegionRatings>('/avalanche-bulletins/ratings/latest', { signal })
      .then((response) => response.data.regions);
  }

  /** The ratings of a day (YYYY-MM-DD): none when the API has nothing stored for it (404) */
  getRatingsOfDay(day: string, signal?: AbortSignal) {
    return this.http
      .get<RegionRatings>(`/avalanche-bulletins/ratings/${day}`, { signal })
      .then((response) => response.data.regions)
      .catch((error: unknown) => {
        if (isHttpError(error) && error.response?.status === 404) return [];
        throw error;
      });
  }

  /**
   * The EAWS services, and the regions they cover: not built yet on every deployment (preprod before production), so a
   * missing endpoint (404) degrades to no service known, rather than failing the map layer
   */
  getServices(signal?: AbortSignal) {
    return this.http
      .get<AvalancheServices>('/avalanche-bulletins/services', { signal })
      .then((response) => response.data.services)
      .catch((error: unknown) => {
        if (isHttpError(error) && error.response?.status === 404) return [];
        throw error;
      });
  }

  /**
   * The EAWS micro-regions valid today, simplified, as GeoJSON (WGS84): drawn by the map layer, and tested against a
   * document's geometry by bulletin-regions.ts. None when the endpoint is not deployed (404). Fetched for the whole of
   * Europe rather than bbox-per-move: the simplified set is small (~500 regions), so one request (cached by
   * `avalanche-regions.ts`, one ETag) is simpler and cheaper than refetching while panning.
   */
  getRegions(lang?: string, signal?: AbortSignal) {
    const code = apiLang(lang);
    const params = { simplified: 1, ...(code ? { lang: code } : {}) };
    return this.http
      .get<AvalancheRegions>('/avalanche-regions', { params, signal })
      .then((response) => response.data)
      .catch((error: unknown) => {
        if (isHttpError(error) && error.response?.status === 404) {
          return { type: 'FeatureCollection', features: [] } as AvalancheRegions;
        }
        throw error;
      });
  }
}

export default new AvalancheBulletinService();
