// the query keys holding the settings of the map, apart from its own module: the router and the lists read them without
// loading the map. None is a search parameter of the lists of documents (the map keeps the other keys of the query)
import { ITINEVERT_POSITION_QUERY_KEY } from '@/js/itinevert-search';

export const MAP_URL_KEYS = ['layer', 'slopes', 'overlays', 'waypoints', 'protection', 'pin'];

// what a list of documents shows: the results, the map or both (DocumentsView)
export const VIEW_URL_KEY = 'view';

// the markers of the map all in the colour of the site (monochrome=true): the map of the site shows their categories
export const MONOCHROME_URL_KEY = 'monochrome';

// the activities the Outings and Routes overlays of the map /map are filtered by (?oact=skitouring,hiking). Not `act`,
// the search filter of the waypoints of the page (its whole query is their search): the overlays have a filter of their
// own. Not one of MAP_URL_KEYS either: the map writes those itself, from what it shows, and keeps the other keys as they are
export const OVERLAY_ACTIVITIES_URL_KEY = 'oact';

// the keys of the query of a list that set how it is shown, not which documents: they are no search filters
// (itvp: the address of a search by public transport, only read by the UI to check a route from it)
export const DISPLAY_URL_KEYS = [
  ...MAP_URL_KEYS,
  VIEW_URL_KEY,
  MONOCHROME_URL_KEY,
  OVERLAY_ACTIVITIES_URL_KEY,
  ITINEVERT_POSITION_QUERY_KEY,
];

// the view of the map: its bbox, written as it moves
export const BBOX_URL_KEY = 'bbox';

// Every key the map, or a page around it, writes into the query by itself, as a choice of the user or a move of the map
// (the display settings, the view): a change of these alone leaves the page where it is (the scroll
// behavior of the router), not a new page. The search filters of a list are not here. A key the map starts to write
// goes here, and nowhere else
export const MAP_STATE_URL_KEYS = [...DISPLAY_URL_KEYS, BBOX_URL_KEY];

// the query without the display settings: the search filters of a list of documents
export function withoutDisplaySettings<T>(query: Record<string, T>): Record<string, T> {
  return Object.fromEntries(Object.entries(query).filter(([key]) => !DISPLAY_URL_KEYS.includes(key)));
}
