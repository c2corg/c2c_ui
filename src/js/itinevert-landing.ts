/** The landing page of Itinévert: the query of the routes listing a search leads to, and the constants of the page. */
import { type ItinevertActivity, type ItinevertLevelId, levelToQuery } from '@/js/itinevert-levels';

/**
 * The collaborative article of the Itinévert page, laid out by the members (layout blocks and modules, ItinevertView):
 * null until it is written, the page shows its draft (itinevert-page.fr.md)
 */
export const ITINEVERT_PAGE_ARTICLE_ID: number | null = null;

/** The query of the routes listing: the activity and the filters of the level, then the search (`itv`, `itvp`) */
export function buildListingQuery(
  searchQuery: Record<string, string>,
  level: ItinevertLevelId,
  activity: ItinevertActivity
): Record<string, string> {
  return { ...levelToQuery(level, activity), ...searchQuery };
}

/**
 * The forum tag of the soft mobility events: the moderators put it on the announcements (challenges, evenings,
 * meetings), the module `events` shows the latest ones
 */
export const ITINEVERT_EVENTS_TAG = 'mobilite-douce';

/** The trips with soft mobility: the outings of two days or more */
export const ITINEVERT_TRIP_MIN_DAYS = 2;

/** The number of days of an outing, the first and the last included; 1 without its dates */
export function outingDays(outing: object): number {
  // the documents of a listing are not typed by kind
  const { date_start: start, date_end: end } = outing as { date_start?: unknown; date_end?: unknown };
  if (typeof start !== 'string' || typeof end !== 'string' || !start || !end) {
    return 1;
  }
  const days = (Date.parse(end) - Date.parse(start)) / 86400000;
  return Number.isFinite(days) ? Math.max(Math.round(days) + 1, 1) : 1;
}

/** A few items drawn at random, so that not everybody goes to the same place */
export function drawAtRandom<T>(items: readonly T[], count: number, random: () => number = Math.random): T[] {
  const pool = [...items];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count);
}
