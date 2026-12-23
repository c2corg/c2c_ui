// The box "When to go" of a route (#5765): its outings by month, how busy the route is compared with the other routes
// of its activity, and the months to go, those of the season that its outings say are the least crowded. The ranks come
// from the API (GET /routes/:id/crowding), computed every night among the routes of the same activity: no threshold
// here but the middle of the ranks.
import type { RouteCrowding } from '@/js/apis/c2c/schemas';

// a month of the chart, 0 for January
export interface WhenToGoMonth {
  month: number;
  outings: number;
  // the height of the bar: its outings compared with the busiest month of the route, 0 to 1; 0 out of season
  height: number;
  // how crowded, compared with the months of the other routes of the activity: 0 (the least) to 1; null out of season
  rank: number | null;
  inSeason: boolean;
  recommended: boolean;
}

export type Busyness = 'very-busy' | 'busy' | 'quiet';

export interface WhenToGo {
  months: WhenToGoMonth[];
  // compared with the other routes of the activity; null with too few outings telling how crowded it was
  busyness: Busyness | null;
  // the months to go (0 for January), and whether they are quiet compared with the other routes or only the least
  // crowded of this one
  recommended: number[];
  quietCompared: boolean;
}

// the outings telling how crowded it was that a recommendation needs, as the rank of the route in the API
const MIN_RATED = 10;

export function busynessOf(rank: number | null): Busyness | null {
  if (rank === null) {
    return null;
  }
  // the busiest fifth, then the half above the middle
  return rank >= 0.8 ? 'very-busy' : rank >= 0.5 ? 'busy' : 'quiet';
}

// null for a route without months: fewer than 20 outings
export function whenToGo(crowding: RouteCrowding): WhenToGo | null {
  if (!crowding.months.length) {
    return null;
  }
  const byMonth = new Map(crowding.months.map((month) => [month.month - 1, month]));
  const inSeason = crowding.months.filter((month) => month.in_season && month.rank !== null);
  const peak = Math.max(...inSeason.map((month) => month.outings), 1);

  let recommended: number[] = [];
  let quietCompared = false;
  if (crowding.rated >= MIN_RATED && inSeason.length) {
    // less crowded than half of the months of the other routes
    recommended = inSeason.filter((month) => month.rank! < 0.5).map((month) => month.month - 1);
    quietCompared = recommended.length > 0;
    if (!quietCompared) {
      // else the least crowded third of the season of the route
      const ranks = inSeason.map((month) => month.rank!);
      const [low, high] = [Math.min(...ranks), Math.max(...ranks)];
      recommended = inSeason.filter((month) => month.rank! <= low + (high - low) / 3).map((month) => month.month - 1);
    }
  }

  return {
    months: Array.from({ length: 12 }, (_, month) => {
      const data = byMonth.get(month);
      const season = !!data?.in_season;
      return {
        month,
        outings: data?.outings ?? 0,
        height: season ? data!.outings / peak : 0,
        rank: season ? (data!.rank ?? null) : null,
        inSeason: season,
        recommended: recommended.includes(month),
      };
    }),
    busyness: busynessOf(crowding.rank),
    recommended,
    quietCompared,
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
