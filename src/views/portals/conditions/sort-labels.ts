// The names of the columns the table is sorted by, for its headers and for the "Sort by" list of the small screens
import type { SortKey } from './conditions';

type Gettext = (text: string, context?: string) => string;

export function sortLabels($gettext: Gettext): Record<SortKey, string> {
  return {
    name: $gettext('Region'),
    danger: $gettext('Danger'),
    trend: $gettext('Trend after'),
    problems: $gettext('Problems'),
    aspects: $gettext('Aspects'),
    snow: $gettext('New snow'),
    depthN: $gettext('Snow depth, north side'),
    depthS: $gettext('Snow depth, south side'),
    lineN: $gettext('Snow line, north side', 'lower limit of the snow cover'),
    lineS: $gettext('Snow line, south side', 'lower limit of the snow cover'),
    distance: $gettext('Distance'),
  };
}
