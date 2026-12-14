/**
 * The levels of the Itinévert landing page: each one is a preset of the filters of the routes listing, in the query
 * keys of the listing (`act`, `hrat`, `hdif`...). The values are proposals, to be validated by the maintainers.
 */

export type ItinevertLevelId = 'beginner' | 'intermediate' | 'confirmed' | 'expert';

export type ItinevertLevelRating = {
  /** The query key of the listing */
  key: string;
  /** The name of the field, for its label */
  field: string;
  min: string;
  max: string;
};

export type ItinevertLevel = {
  id: ItinevertLevelId;
  /** The activities (`act`) */
  activities: string[];
  /** The rating filters: a range of values, from the easiest to the hardest */
  ratings?: ItinevertLevelRating[];
  /** The height difference range in meters (`hdif`): a maximum only, 0 is the minimum of the filter */
  heightDiffMax?: number;
};

export const ITINEVERT_LEVELS: readonly ItinevertLevel[] = [
  // easy walks of a family: short and with no difficulty
  {
    id: 'beginner',
    activities: ['hiking'],
    ratings: [{ key: 'hrat', field: 'hiking_rating', min: 'T1', max: 'T2' }],
    heightDiffMax: 600,
  },
  // the usual hikes of a day, up to 1200 m of height difference
  {
    id: 'intermediate',
    activities: ['hiking'],
    ratings: [{ key: 'hrat', field: 'hiking_rating', min: 'T1', max: 'T3' }],
    heightDiffMax: 1200,
  },
  // no limit of height difference, but not the very technical terrain (T5 and above are left aside)
  {
    id: 'confirmed',
    activities: ['hiking'],
    ratings: [{ key: 'hrat', field: 'hiking_rating', min: 'T1', max: 'T4' }],
  },
  // mountaineering, climbing and ski touring: dangerous terrain, no filter of difficulty
  {
    id: 'expert',
    activities: ['hiking', 'mountain_climbing', 'rock_climbing', 'snow_ice_mixed', 'ice_climbing', 'skitouring'],
  },
];

export function findLevel(id: string | null | undefined): ItinevertLevel | undefined {
  return ITINEVERT_LEVELS.find((level) => level.id === id);
}

/** The query of the routes listing of a level */
export function levelToQuery(level: ItinevertLevel): Record<string, string> {
  const query: Record<string, string> = { act: level.activities.join(',') };
  for (const { key, min, max } of level.ratings ?? []) {
    query[key] = `${min},${max}`;
  }
  if (level.heightDiffMax !== undefined) {
    query.hdif = `0,${level.heightDiffMax}`;
  }
  return query;
}
