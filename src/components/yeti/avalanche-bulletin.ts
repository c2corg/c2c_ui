import type {
  AvalancheDay,
  DangerRating,
  DangerRatingValue,
  ValidTimePeriod,
} from '@/js/apis/avalanche-bulletin-service';

// the danger of a day is current until the end of the bulletin it comes from: a page may stay open past it
export const isCurrent = ({ danger }: Pick<AvalancheDay, 'danger'>, now = Date.now()) =>
  !danger?.validEnd || Date.parse(danger.validEnd) > now;

// The problems of a bulletin (EAWS avalancheProblems, and Météo-France's situations avalancheuses typiques, the same
// ids): labels for ProblemIcon.vue (BulletinDetail.vue, the map layer's popup)
export function problemLabel($gettext: (text: string) => string, type: string): string {
  const labels: Record<string, string> = {
    new_snow: $gettext('New snow'),
    wind_slab: $gettext('Wind slab'),
    persistent_weak_layers: $gettext('Persistent weak layers'),
    wet_snow: $gettext('Wet snow'),
    gliding_snow: $gettext('Gliding snow'),
    cornices: $gettext('Cornices'),
    no_distinct_avalanche_problem: $gettext('No distinct avalanche problem'),
    favourable_situation: $gettext('Favourable situation'),
  };
  // an own key only: a type such as "constructor" must not find Object's members
  return Object.hasOwn(labels, type) ? labels[type] : type;
}

const DANGER_NUMBERS: Partial<Record<DangerRatingValue, number>> = {
  low: 1,
  moderate: 2,
  considerable: 3,
  high: 4,
  very_high: 5,
};

export function dangerNumber(value?: DangerRatingValue): number | undefined {
  return value ? DANGER_NUMBERS[value] : undefined;
}

/**
 * The danger at an elevation (the highest point of a route): the highest of the ratings whose elevation band holds it,
 * morning and afternoon. The highest of all when the elevation is unknown, or no band can tell (treeline bounds).
 */
export function dangerAtElevation(ratings: DangerRating[] = [], elevation?: number | null): number | undefined {
  const numbers = (rs: DangerRating[]) => rs.map((r) => dangerNumber(r.mainValue) ?? 0);
  const all = numbers(ratings);
  const max = all.length ? Math.max(...all) || undefined : undefined;
  if (elevation === null || elevation === undefined) {
    return max;
  }
  // a bound in meters, or null when it cannot be compared (treeline)
  const meters = (bound?: string) => (bound === undefined ? undefined : /^\d+$/.test(bound) ? Number(bound) : null);
  // a band that cannot be compared could be the one of the elevation: the highest, to be safe
  const comparable = (r: DangerRating) =>
    meters(r.elevation?.lowerBound) !== null && meters(r.elevation?.upperBound) !== null;
  if (!ratings.every(comparable)) {
    return max;
  }
  const holding = ratings.filter((r) => {
    const [lower, upper] = [meters(r.elevation?.lowerBound), meters(r.elevation?.upperBound)];
    return (
      lower !== null &&
      upper !== null &&
      (lower === undefined || elevation >= lower) &&
      (upper === undefined || elevation < upper)
    );
  });
  return holding.length ? Math.max(...numbers(holding)) || undefined : max;
}

/** The input of DangerLevel.vue: the altitude is its label, as api.ensg.eu gives it */
export type DangerLevelInput = {
  low?: number;
  high?: number;
  altitude?: string;
  lowEvol?: number;
  highEvol?: number;
};

/** The danger ratings as DangerLevel draws them: below and above the elevation threshold, and their afternoon change */
export function toDangerLevel(ratings: DangerRating[] = []): DangerLevelInput {
  const ofPeriod = (period: ValidTimePeriod) => ratings.filter((r) => (r.validTimePeriod ?? 'all_day') === period);
  const later = ofPeriod('later');
  const earlier = later.length ? ofPeriod('earlier') : ofPeriod('all_day');
  const below = (rs: DangerRating[]) => rs.find((r) => !r.elevation?.lowerBound);
  const above = (rs: DangerRating[]) => rs.find((r) => r.elevation?.lowerBound);
  // the afternoon value, when it changes
  const evolution = (morning?: DangerRating, afternoon?: DangerRating) => {
    const value = dangerNumber(afternoon?.mainValue);
    return value !== dangerNumber(morning?.mainValue) ? value : undefined;
  };

  const [morningBelow, morningAbove] = [below(earlier), above(earlier)];
  if (morningBelow && morningAbove) {
    return {
      low: dangerNumber(morningBelow.mainValue),
      high: dangerNumber(morningAbove.mainValue),
      altitude: `${morningAbove.elevation!.lowerBound} m`,
      lowEvol: later.length ? evolution(morningBelow, below(later)) : undefined,
      highEvol: later.length ? evolution(morningAbove, above(later)) : undefined,
    };
  }
  const single = morningBelow ?? morningAbove;
  return {
    low: dangerNumber(single?.mainValue),
    lowEvol: later.length ? evolution(single, later[0]) : undefined,
  };
}

/** A text of a bulletin without its HTML (<br/>, and SLF's headings and lists), its lines kept */
export function plainText(text?: string): string {
  if (!text) {
    return '';
  }
  const lines = text.replace(/<br\s*\/?>|<\/(?:p|li|div|h[1-6])>/gi, '\n').replace(/<li(?:\s[^>]*)?>/gi, '• ');
  // parsed, not rendered: nothing runs
  const plain = new DOMParser().parseFromString(lines, 'text/html').body.textContent ?? '';
  return plain.replace(/\n\s*\n+/g, '\n').trim();
}

/**
 * The continuous snow cover limits of a bulletin of Météo-France, as a sentence: each side that has one, alone or with
 * the other (the chart of the snow depth draws them, and says them when it draws no depth)
 */
export function snowLimitsText(
  $gettext: (text: string, params?: Record<string, string | number>) => string,
  meters: (elevation: number) => string,
  north?: number,
  south?: number
): string {
  if (north !== undefined && south !== undefined) {
    return $gettext('Continuous snow cover from %{north} (north side), %{south} (south side)', {
      north: meters(north),
      south: meters(south),
    });
  }
  if (north !== undefined) {
    return $gettext('Continuous snow cover from %{elevation} (north side)', { elevation: meters(north) });
  }
  if (south !== undefined) {
    return $gettext('Continuous snow cover from %{elevation} (south side)', { elevation: meters(south) });
  }
  return '';
}

/** An elevation in meters in the language of the UI (zh_CN is not a locale for Intl: zh-CN is) */
export function formatMeters(elevation: number, language: string): string {
  return `${elevation.toLocaleString(language.replace('_', '-'))} m`;
}
