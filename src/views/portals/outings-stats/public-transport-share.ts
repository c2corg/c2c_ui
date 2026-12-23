// The share of the outings declared by public transport (the "public transport" box of the outing), by year: the
// indicator of the Mountain care work (c2corg/c2c_ui#5757).

export interface TransportOuting {
  date_start?: string | null;
  public_transport?: boolean | null;
}

export interface PublicTransportYear {
  year: number;
  // the outings of the year, and those by public transport
  total: number;
  count: number;
  share: number;
}

// a year of fewer outings gives a share too noisy to draw
export const MIN_YEAR_OUTINGS = 10;

/** The years, in order, with their outings and the share by public transport; the years of too few outings left out. */
export function publicTransportShares(
  outings: TransportOuting[],
  minOutings = MIN_YEAR_OUTINGS
): PublicTransportYear[] {
  const byYear = new Map<number, { total: number; count: number }>();
  for (const outing of outings) {
    const match = /^(\d{4})-/.exec(outing.date_start ?? '');
    if (!match) {
      continue;
    }
    const year = parseInt(match[1]!, 10);
    const entry = byYear.get(year) ?? { total: 0, count: 0 };
    entry.total++;
    if (outing.public_transport) {
      entry.count++;
    }
    byYear.set(year, entry);
  }
  return [...byYear.entries()]
    .filter(([, { total }]) => total >= minOutings)
    .sort(([a], [b]) => a - b)
    .map(([year, { total, count }]) => ({ year, total, count, share: count / total }));
}
