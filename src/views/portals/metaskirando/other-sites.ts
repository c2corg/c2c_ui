// The "Other sites" of a waypoint or a route page: the partner outings linked to the waypoint (GET /partner-outings?w=)
// and the partner routes of the waypoint or of the route (GET /partner-routes), which the API matches to the c2c
// routes. The links and the matches are the API's: nothing is guessed on the UI side (use-other-sites.ts).
import type {
  PartnerOuting,
  PartnerOutingsQuery,
  PartnerRoute,
  PartnerRoutesQuery,
} from '@/js/apis/partner-outings-service';
import { SOURCE_COLORS } from '@/js/partner-sources';

// the window of the outings and of their counts; the API allows 366 days with `w`
export const OTHER_SITES_DAYS = 365;
// the rows shown before "Show more"
export const OTHER_SITES_ROWS = 10;
// the rows asked: a waypoint with more partner outings in a year is not expected (the API allows 300)
const OUTINGS_LIMIT = 300;
const ROUTES_LIMIT = 100;

// the sources asked for the outings of a waypoint: without 'c2c' the API leaves out the c2c outings of the routes of
// the waypoint, which the box lists already. The API answers 400 to a name it does not know, hence `isBadRequest`.
export const PARTNER_SOURCES = Object.keys(SOURCE_COLORS).filter((source) => source !== 'c2c');

// the roles of a waypoint in an outing, the best first
export const ROLES = ['summit', 'start', 'end', 'hut'];

// the languages of the API (`pl`): it answers 400 to the others, such as the Hungarian of the UI, and calls zh_CN 'zh'
const API_LANGS = ['fr', 'it', 'de', 'en', 'es', 'ca', 'eu', 'sl', 'zh'];

/** The language of the page as the `pl` parameter of the API, none for a language it does not have */
export function apiLang(lang: string | undefined): string | undefined {
  const code = lang === 'zh_CN' ? 'zh' : lang;
  return code && API_LANGS.includes(code) ? code : undefined;
}

/** YYYY-MM-DD of a date, in UTC as the API counts the days */
const isoDay = (date: Date) => date.toISOString().slice(0, 10);

/** The `date` parameter of the API: the last `OTHER_SITES_DAYS` days */
export function otherSitesDate(now = new Date()): string {
  const start = new Date(now.getTime() - OTHER_SITES_DAYS * 24 * 3600 * 1000);
  return `${isoDay(start)},${isoDay(now)}`;
}

/** The query of the partner outings linked to a waypoint */
export function outingsQuery(waypoint: number, lang?: string, now = new Date()): PartnerOutingsQuery {
  return { w: waypoint, date: otherSitesDate(now), sources: PARTNER_SOURCES, limit: OUTINGS_LIMIT, pl: apiLang(lang) };
}

/** The query of the partner routes of a waypoint, or of the route (those that match it) */
export function routesQuery(
  document: { type?: string; document_id?: number },
  lang?: string,
  now = new Date()
): PartnerRoutesQuery | null {
  if (document.document_id === undefined || !['w', 'r'].includes(document.type ?? '')) {
    return null;
  }
  return {
    [document.type === 'w' ? 'w' : 'r']: document.document_id,
    date: otherSitesDate(now),
    limit: ROUTES_LIMIT,
    pl: apiLang(lang),
  };
}

/** Whether the API refused the query (it does not know a name of `sources`) */
export const isBadRequest = (error: unknown) => (error as { response?: { status?: number } })?.response?.status === 400;

/** The outings of the partner sites, each once, in the order of the API (the newest first), without those of c2c */
export function otherSiteOutings(items: PartnerOuting[]): PartnerOuting[] {
  const seen = new Set<string>();
  return items.filter((outing) => {
    if (outing.source === 'c2c' || seen.has(outing.id)) {
      return false;
    }
    seen.add(outing.id);
    return true;
  });
}

/** The part the waypoint plays in the outing: the best of its roles when it passes by it more than once, if known */
export function roleOf(outing: PartnerOuting, waypoint: number | undefined): string | null {
  const roles = (outing.waypoints ?? []).filter((link) => link.document_id === waypoint).map((link) => link.role);
  return ROLES.find((role) => roles.includes(role)) ?? null;
}

/** The ids of a list of outings */
export const outingIds = (outings: PartnerOuting[]) => outings.map((outing) => outing.id);

export type RoutesBySite = {
  // the partner routes matching a c2c route shown, by its document id
  matched: Map<number, PartnerRoute[]>;
  // the others: no match, or a match to a route the box does not list
  others: PartnerRoute[];
};

/** The partner routes by the c2c route of `shown` (the document ids listed in the box) they match, and the rest */
export function routesBySite(routes: PartnerRoute[], shown: number[]): RoutesBySite {
  const result: RoutesBySite = { matched: new Map(), others: [] };
  const seen = new Set<string>();
  for (const route of routes) {
    if (seen.has(route.id)) {
      continue;
    }
    seen.add(route.id);
    const id = route.match?.document_id;
    if (id !== undefined && shown.includes(id)) {
      result.matched.set(id, [...(result.matched.get(id) ?? []), route]);
    } else {
      result.others.push(route);
    }
  }
  return result;
}
