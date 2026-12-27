// climbing and alpinism: the map matters less there than the content
const SMALL_MAP_ACTIVITIES: readonly string[] = [
  'rock_climbing',
  'ice_climbing',
  'mountain_climbing',
  'snow_ice_mixed',
];

// whether the map column of a document page is widened: none of its activities is climbing or alpinism
export function hasWideMap(activities: readonly (string | null | undefined)[] | null | undefined) {
  const known = activities?.filter((activity): activity is string => !!activity) ?? [];
  return known.length > 0 && !known.some((activity) => SMALL_MAP_ACTIVITIES.includes(activity));
}
