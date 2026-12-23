// The season of a set of outings over the years: the share of the outings of each month, for sliding windows of years.
// Shares, not counts: the site has more outings every year, a share neutralises that growth.

// an outing as the statistics read it: its first day (YYYY-MM-DD)
export interface DatedOuting {
  date_start?: string | null;
}

// the outings of a window of years [start, end], and the share of each month (January = 0), from 0 to 1
export interface SeasonWindow {
  start: number;
  end: number;
  count: number;
  shares: number[];
}

// a window covers WINDOW_YEARS years, and a window of fewer than MIN_WINDOW_OUTINGS outings is too small to compare
export const WINDOW_YEARS = 5;
export const MIN_WINDOW_OUTINGS = 20;
// below MIN_TOTAL_OUTINGS outings in all, there is no season to show
export const MIN_TOTAL_OUTINGS = 50;

// the year and the month (0 to 11) of an outing, null without a valid date
function yearAndMonth(outing: DatedOuting): [number, number] | null {
  const match = /^(\d{4})-(\d{2})/.exec(outing.date_start ?? '');
  if (!match) {
    return null;
  }
  const month = parseInt(match[2]!, 10) - 1;
  return month >= 0 && month < 12 ? [parseInt(match[1]!, 10), month] : null;
}

/**
 * The windows of `windowYears` years, one per year (they slide by one year), from the first year of the outings to the
 * last one; the windows with fewer than `minOutings` outings are left out. A multi-day outing counts once, in the month
 * of its first day. No window when there are fewer than `minTotal` outings.
 */
export function seasonWindows(
  outings: DatedOuting[],
  { windowYears = WINDOW_YEARS, minOutings = MIN_WINDOW_OUTINGS, minTotal = MIN_TOTAL_OUTINGS } = {}
): SeasonWindow[] {
  // the outings of each month, by year
  const byYear = new Map<number, number[]>();
  let total = 0;
  for (const outing of outings) {
    const date = yearAndMonth(outing);
    if (!date) {
      continue;
    }
    const [year, month] = date;
    let months = byYear.get(year);
    if (!months) {
      months = new Array<number>(12).fill(0);
      byYear.set(year, months);
    }
    months[month]!++;
    total++;
  }
  if (total < minTotal) {
    return [];
  }

  const years = [...byYear.keys()];
  const first = Math.min(...years);
  const last = Math.max(...years);
  // fewer years than a window: one window, all the years
  const width = Math.min(windowYears, last - first + 1);

  const windows: SeasonWindow[] = [];
  for (let start = first; start + width - 1 <= last; start++) {
    const end = start + width - 1;
    const counts = new Array<number>(12).fill(0);
    for (let year = start; year <= end; year++) {
      byYear.get(year)?.forEach((count, month) => (counts[month]! += count));
    }
    const count = counts.reduce((sum, n) => sum + n, 0);
    if (count >= minOutings) {
      windows.push({ start, end, count, shares: counts.map((n) => n / count) });
    }
  }
  return windows;
}

// the month with the most outings of a window (the first one on a tie)
export function peakMonth(window: SeasonWindow): number {
  return window.shares.reduce((best, share, month) => (share > window.shares[best]! ? month : best), 0);
}

// the months whose share changed most from `reference` to `compared`, largest change first: [month, difference]
export function biggestChanges(reference: SeasonWindow, compared: SeasonWindow, count = 3): [number, number][] {
  return compared.shares
    .map((share, month): [number, number] => [month, share - reference.shares[month]!])
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
    .slice(0, count);
}
