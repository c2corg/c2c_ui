// The box "Frequentation" of a route (#5765): its outings by month, in the colour of what most of them say of the crowd
// (frequentation), how busy the route is compared with the other routes of its activity, and the months to go: those
// of the season when few people are met. From the API (GET /routes/:id/crowding), computed every night.
import type { RouteCrowding } from '@/js/apis/c2c/schemas';

// the answers of the outings about the crowd, from the least to the most
export const FREQUENTATIONS = ['quiet', 'some', 'crowded', 'overcrowded'] as const;
export type Frequentation = (typeof FREQUENTATIONS)[number];

// the colour of a bar: few people (quiet, some), crowded, overcrowded; unknown with too few answers
export type Crowd = 'few' | 'crowded' | 'overcrowded' | 'unknown';

// a month of the chart, 0 for January
export interface WhenToGoMonth {
  month: number;
  outings: number;
  // the height of the bar: its outings compared with the busiest month of the route, 0 to 1; 0 out of season
  height: number;
  inSeason: boolean;
  // what most of its outings say (the median answer); null with fewer than MIN_ANSWERS, or out of season
  frequentation: Frequentation | null;
  crowd: Crowd;
  recommended: boolean;
}

export type Busyness = 'very-busy' | 'busy' | 'quiet';

export interface WhenToGo {
  months: WhenToGoMonth[];
  // compared with the other routes of the activity; null with too few outings telling how crowded it was
  busyness: Busyness | null;
  // the months to go (0 for January), and whether few people are met then or they are only the least crowded months
  recommended: number[];
  fewPeople: boolean;
}

// the answers a month needs for its colour
export const MIN_ANSWERS = 5;

export function busynessOf(rank: number | null): Busyness | null {
  if (rank === null) {
    return null;
  }
  // the busiest fifth, then the half above the middle
  return rank >= 0.8 ? 'very-busy' : rank >= 0.5 ? 'busy' : 'quiet';
}

// the median answer: the first one that more than half of the answers reach (a tie goes to the more crowded: no month
// recommended by a hair); null with too few answers
export function medianFrequentation(counts: Record<Frequentation, number>): Frequentation | null {
  const total = FREQUENTATIONS.reduce((sum, level) => sum + counts[level], 0);
  if (total < MIN_ANSWERS) {
    return null;
  }
  let reached = 0;
  for (const level of FREQUENTATIONS) {
    reached += counts[level];
    if (reached * 2 > total) {
      return level;
    }
  }
  return null;
}

const crowdOf = (frequentation: Frequentation | null): Crowd =>
  frequentation === null ? 'unknown' : frequentation === 'quiet' || frequentation === 'some' ? 'few' : frequentation;

// null for a route without months: fewer than 20 outings
export function whenToGo(crowding: RouteCrowding): WhenToGo | null {
  if (!crowding.months.length) {
    return null;
  }
  const byMonth = new Map(crowding.months.map((month) => [month.month - 1, month]));
  const inSeason = crowding.months.filter((month) => month.in_season);
  const peak = Math.max(...inSeason.map((month) => month.outings), 1);
  const medians = new Map(crowding.months.map((month) => [month.month - 1, medianFrequentation(month.frequentation)]));

  // the months of the season whose answers are known: those when few people are met, else the least crowded ones if
  // they are less crowded than others
  const known = inSeason
    .map((month) => month.month - 1)
    .filter((month) => medians.get(month))
    .map((month) => ({ month, level: FREQUENTATIONS.indexOf(medians.get(month)!) }));
  let recommended = known.filter(({ level }) => level <= 1).map(({ month }) => month);
  const fewPeople = recommended.length > 0;
  if (!fewPeople && known.length) {
    const levels = known.map(({ level }) => level);
    const [low, high] = [Math.min(...levels), Math.max(...levels)];
    recommended = low < high ? known.filter(({ level }) => level === low).map(({ month }) => month) : [];
  }

  return {
    months: Array.from({ length: 12 }, (_, month) => {
      const data = byMonth.get(month);
      const season = !!data?.in_season;
      const frequentation = season ? (medians.get(month) ?? null) : null;
      return {
        month,
        outings: data?.outings ?? 0,
        height: season ? data!.outings / peak : 0,
        inSeason: season,
        frequentation,
        crowd: crowdOf(frequentation),
        recommended: recommended.includes(month),
      };
    }),
    busyness: busynessOf(crowding.rank),
    recommended,
    fewPeople,
  };
}

// the months as periods of months in a row, the year going round: [8, 9] gives [[8, 9]], [11, 0, 1] gives [[11, 1]]
export function periods(months: number[]): [number, number][] {
  if (!months.length) {
    return [];
  }
  if (months.length === 12) {
    return [[0, 11]];
  }
  const set = new Set(months);
  // a period starts with a month whose month before is not in the set
  const starts = [...set].filter((month) => !set.has((month + 11) % 12)).sort((a, b) => a - b);
  return starts.map((start) => {
    let end = start;
    while (set.has((end + 1) % 12)) {
      end = (end + 1) % 12;
    }
    return [start, end];
  });
}
