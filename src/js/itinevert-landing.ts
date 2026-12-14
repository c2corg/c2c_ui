/** The landing page of Itinévert: the query of the routes listing a search leads to, and the constants of the page. */
import petzlLogo from '@/assets/img/yeti/logo-fondation-petzl.jpg';
import { type ItinevertLevel, levelToQuery } from '@/js/itinevert-levels';

/**
 * The article of the community guide of the soft mobility: a placeholder (the article of the page "Sustainable mobility
 * on Camptocamp" until the guide is written, edited by the community)
 */
export const ITINEVERT_GUIDE_ARTICLE_ID = 219828;

/** The partners of the project, in the order of the page: the logo is the one of the repo assets, when there is one */
export type ItinevertPartner = { name: string; url: string; logo?: string };

export const ITINEVERT_PARTNERS: readonly ItinevertPartner[] = [
  { name: 'Petzl Foundation', url: 'https://www.petzl.com/fondation', logo: petzlLogo },
  { name: 'FFCAM', url: 'https://www.ffcam.fr' },
  { name: 'Protect Our Winters', url: 'https://protectourwinters.fr' },
  { name: 'Alpes-là', url: 'https://alpes-la.fr' },
];

/** The query of the routes listing: the filters of the level, if any, and the search (`itv`, `itvp`) */
export function buildListingQuery(
  searchQuery: Record<string, string>,
  level?: ItinevertLevel | null
): Record<string, string> {
  return { ...(level ? levelToQuery(level) : {}), ...searchQuery };
}
