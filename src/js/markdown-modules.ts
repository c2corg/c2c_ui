import { type Component, defineAsyncComponent } from 'vue';

import { ITINEVERT_TRIP_MIN_DAYS } from '@/js/itinevert-landing';

/**
 * The modules a text may hold, `[module=name option=value]` (layout-blocks.ts): the parts of a page of the wiki that
 * the site computes, laid out by the members among their texts and cards (the Itinévert page, the pages of the towns).
 * Loaded only by the pages that hold them. An unknown module shows nothing.
 */
export type MarkdownModule = {
  component: Component;
  /** The props of the component, from the options written and the document of the text */
  props: (options: Record<string, string>, documentId: number | undefined) => Record<string, unknown>;
};

// a number of items written as an option: 1 to 12
function countOf(value: string | undefined, fallback: number): number {
  const count = Number(value);
  return Number.isInteger(count) && count >= 1 && count <= 12 ? count : fallback;
}

const recentOutings = defineAsyncComponent(() => import('@/components/itinevert/modules/ItinevertRecentOutings.vue'));

const MODULES: Record<string, MarkdownModule> = {
  // the search of the routes reachable by public transport
  search: {
    component: defineAsyncComponent(() => import('@/components/itinevert/ItinevertLandingSearch.vue')),
    props: () => ({}),
  },
  // the number of outings with soft mobility
  stats: {
    component: defineAsyncComponent(() => import('@/components/itinevert/modules/ItinevertStats.vue')),
    props: () => ({}),
  },
  // the latest outings with soft mobility
  outings: {
    component: recentOutings,
    props: (options) => ({ count: countOf(options.count, 3) }),
  },
  // the latest trips (outings of several days) with soft mobility
  trips: {
    component: recentOutings,
    props: (options) => ({ count: countOf(options.count, 3), minDays: countOf(options.days, ITINEVERT_TRIP_MIN_DAYS) }),
  },
  // the latest topics of the forum with a tag (the soft mobility events by default)
  events: {
    component: defineAsyncComponent(() => import('@/components/itinevert/modules/ItinevertEvents.vue')),
    props: (options) => ({ count: countOf(options.count, 3), ...(options.tag ? { tag: options.tag } : {}) }),
  },
  // ideas of outings by public transport from the hubs of the page of a town (its access waypoints)
  ideas: {
    component: defineAsyncComponent(() => import('@/components/itinevert/modules/ItinevertIdeas.vue')),
    props: (options, documentId) => ({ page: documentId, count: countOf(options.count, 6) }),
  },
  // the logos of the partners of Itinévert, to their sites
  partners: {
    component: defineAsyncComponent(() => import('@/components/itinevert/modules/ItinevertPartners.vue')),
    props: () => ({}),
  },
};

export function moduleOf(name: string): MarkdownModule | undefined {
  return Object.hasOwn(MODULES, name) ? MODULES[name] : undefined;
}
