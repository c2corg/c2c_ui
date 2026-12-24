/** The landing page of Itinévert: the query of the routes listing a search leads to, and the constants of the page. */
import logoAlpesLa from '@/assets/img/itinevert/logo-alpes-la.jpg';
import logoFfcam from '@/assets/img/itinevert/logo-ffcam.png';
import logoMountainWilderness from '@/assets/img/itinevert/logo-mountain-wilderness.svg';
import logoProtectOurWinters from '@/assets/img/itinevert/logo-protect-our-winters.svg';
import petzlLogo from '@/assets/img/yeti/logo-fondation-petzl.jpg';
import { type ItinevertActivity, type ItinevertLevelId, levelToQuery } from '@/js/itinevert-levels';

/** The partners of the project (the module `partners`), in the order of the page, with their logo (from their sites) */
export type ItinevertPartner = { name: string; url: string; logo: string };

export const ITINEVERT_PARTNERS: readonly ItinevertPartner[] = [
  { name: 'Fondation Petzl', url: 'https://www.fondation-petzl.org', logo: petzlLogo },
  { name: 'FFCAM', url: 'https://www.ffcam.fr', logo: logoFfcam },
  { name: 'Mountain Wilderness France', url: 'https://www.mountainwilderness.fr', logo: logoMountainWilderness },
  { name: 'Protect Our Winters France', url: 'https://www.protectourwinters.fr', logo: logoProtectOurWinters },
  { name: 'Alpes-là', url: 'https://alpes-la.org', logo: logoAlpesLa },
];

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

/**
 * Draws at random items of different kinds: one of each kind in turn (the kinds in a random order), then a second of
 * each... The ideas of every activity: a few of each, not the hikes alone because they are the most.
 */
export function drawDiverse<T extends { activities?: readonly string[] | null }>(
  items: readonly T[],
  count: number,
  random: () => number = Math.random
): T[] {
  const groups = new Map<string, T[]>();
  for (const item of drawAtRandom(items, items.length, random)) {
    const kind = item.activities?.[0] ?? '';
    groups.set(kind, [...(groups.get(kind) ?? []), item]);
  }
  const queues = drawAtRandom([...groups.values()], groups.size, random);
  const drawn: T[] = [];
  while (drawn.length < count && queues.some((queue) => queue.length)) {
    for (const queue of queues) {
      const item = queue.shift();
      if (item && drawn.length < count) {
        drawn.push(item);
      }
    }
  }
  return drawn;
}
