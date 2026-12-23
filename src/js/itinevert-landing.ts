/** The landing page of Itinévert: the query of the routes listing a search leads to, and the constants of the page. */
import logoAlpesLa from '@/assets/img/itinevert/logo-alpes-la.jpg';
import logoFfcam from '@/assets/img/itinevert/logo-ffcam.png';
import logoMountainWilderness from '@/assets/img/itinevert/logo-mountain-wilderness.svg';
import logoProtectOurWinters from '@/assets/img/itinevert/logo-protect-our-winters.svg';
import petzlLogo from '@/assets/img/yeti/logo-fondation-petzl.jpg';
import { type ItinevertActivity, type ItinevertLevelId, levelToQuery } from '@/js/itinevert-levels';

/**
 * The article of the community guide of the soft mobility: a placeholder (the article of the page "Sustainable mobility
 * on Camptocamp" until the guide is written, edited by the community)
 */
export const ITINEVERT_GUIDE_ARTICLE_ID = 219828;

/** A route of the topoguide accessible by public transport, to show its page (Charmant Som, from the col de Porte) */
export const ITINEVERT_EXAMPLE_ROUTE_ID = 200798;

/** The partners of the project, in the order of the page, with their logo (from their own websites) */
export type ItinevertPartner = { name: string; url: string; logo: string };

export const ITINEVERT_PARTNERS: readonly ItinevertPartner[] = [
  { name: 'Fondation Petzl', url: 'https://www.fondation-petzl.org', logo: petzlLogo },
  { name: 'FFCAM', url: 'https://www.ffcam.fr', logo: logoFfcam },
  { name: 'Mountain Wilderness France', url: 'https://www.mountainwilderness.fr', logo: logoMountainWilderness },
  { name: 'Protect Our Winters France', url: 'https://www.protectourwinters.fr', logo: logoProtectOurWinters },
  { name: 'Alpes-là', url: 'https://alpes-la.org', logo: logoAlpesLa },
];

/** The query of the routes listing: the activity and the filters of the level, then the search (`itv`, `itvp`) */
export function buildListingQuery(
  searchQuery: Record<string, string>,
  level: ItinevertLevelId,
  activity: ItinevertActivity
): Record<string, string> {
  return { ...levelToQuery(level, activity), ...searchQuery };
}
