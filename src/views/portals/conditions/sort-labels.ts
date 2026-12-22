// The names of the columns the table is sorted by, for its headers and for the "Sort by" list of the small screens
import type { SortKey } from './conditions';

type Gettext = (text: string) => string;

export function sortLabels($gettext: Gettext): Record<SortKey, string> {
  const north = $gettext('north side');
  const south = $gettext('south side');
  return {
    name: $gettext('Region'),
    danger: $gettext('Danger'),
    trend: $gettext('Trend after'),
    problems: $gettext('Problems'),
    aspects: $gettext('Aspects'),
    snow: $gettext('New snow'),
    depthN: `${$gettext('Snow depth')}, ${north}`,
    depthS: `${$gettext('Snow depth')}, ${south}`,
    lineN: `${$gettext('Snow line')}, ${north}`,
    lineS: `${$gettext('Snow line')}, ${south}`,
    distance: $gettext('Distance'),
  };
}
