/**
 * The activities and the levels of the Itinévert landing page (the validated mockup): a level is a preset of the
 * filters of the routes listing, in its query keys (`hrat`, `hdif`, `time`...), for the chosen activity.
 *
 * The mockup gives the levels of hiking; the other activities follow the same steps on their own rating scale. These
 * values are proposals, to be validated by the maintainers.
 */

export const ITINEVERT_ACTIVITIES = [
  'hiking',
  'snowshoeing',
  'skitouring',
  'mountain_climbing',
  'rock_climbing',
] as const;

export type ItinevertActivity = (typeof ITINEVERT_ACTIVITIES)[number];

export type ItinevertLevelId = 'family' | 'regular' | 'confirmed' | 'expert' | 'custom';

export const ITINEVERT_LEVEL_IDS: readonly ItinevertLevelId[] = ['family', 'regular', 'confirmed', 'expert', 'custom'];

/** The level of the terrain where a fall can be fatal: shown as dangerous */
export const DANGEROUS_LEVEL: ItinevertLevelId = 'expert';

export type ItinevertRating = {
  /** The query key of the listing */
  key: string;
  /** The name of the field, for its label */
  field: string;
  min: string;
  max: string;
};

/** The filters of a level for an activity */
export type ItinevertPreset = {
  rating?: ItinevertRating;
  /** The height difference range in meters (`hdif`): a maximum only, 0 is the minimum of the filter */
  heightDiffMax?: number;
  /** The routes of one day at most (`time`) */
  oneDay?: boolean;
};

type Scale = { key: string; field: string };

const SCALES: Record<ItinevertActivity, Scale> = {
  hiking: { key: 'hrat', field: 'hiking_rating' },
  snowshoeing: { key: 'wrat', field: 'snowshoe_rating' },
  skitouring: { key: 'trat', field: 'ski_rating' },
  mountain_climbing: { key: 'grat', field: 'global_rating' },
  rock_climbing: { key: 'frat', field: 'rock_free_rating' },
};

// per activity, the ratings of the levels: [min, max]
const RATINGS: Record<ItinevertActivity, Record<Exclude<ItinevertLevelId, 'custom'>, [string, string]>> = {
  // the mockup
  hiking: { family: ['T1', 'T2'], regular: ['T1', 'T3'], confirmed: ['T1', 'T3'], expert: ['T4', 'T5'] },
  snowshoeing: { family: ['R1', 'R2'], regular: ['R1', 'R3'], confirmed: ['R1', 'R3'], expert: ['R4', 'R5'] },
  skitouring: { family: ['1.1', '1.3'], regular: ['1.1', '2.3'], confirmed: ['1.1', '3.3'], expert: ['4.1', '5.6'] },
  mountain_climbing: { family: ['F', 'F+'], regular: ['F', 'PD+'], confirmed: ['F', 'AD+'], expert: ['D-', 'ED7'] },
  rock_climbing: { family: ['2', '4c'], regular: ['2', '5c+'], confirmed: ['2', '6b+'], expert: ['6c', '9c+'] },
};

/** The filters of a level for an activity: none for the level where the user chooses the filters */
export function levelPreset(level: ItinevertLevelId, activity: ItinevertActivity): ItinevertPreset {
  if (level === 'custom') {
    return {};
  }
  const [min, max] = RATINGS[activity][level];
  const preset: ItinevertPreset = { rating: { ...SCALES[activity], min, max } };
  if (level === 'family') {
    preset.heightDiffMax = 600;
    preset.oneDay = true;
  } else if (level === 'regular') {
    preset.heightDiffMax = 1200;
  }
  return preset;
}

/** The query of the routes listing of an activity and a level */
export function levelToQuery(level: ItinevertLevelId, activity: ItinevertActivity): Record<string, string> {
  const preset = levelPreset(level, activity);
  const query: Record<string, string> = { act: activity };
  if (preset.rating) {
    query[preset.rating.key] = `${preset.rating.min},${preset.rating.max}`;
  }
  if (preset.heightDiffMax !== undefined) {
    query.hdif = `0,${preset.heightDiffMax}`;
  }
  if (preset.oneDay) {
    query.time = '1,1';
  }
  return query;
}
