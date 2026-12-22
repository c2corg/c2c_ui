// The activities the Outings and Routes overlays of /map are filtered by: one selection for both, in the query of the
// page (?oact=skitouring,hiking, OVERLAY_ACTIVITIES_URL_KEY). The widget is that of the filters of the lists (the field
// `activities`, QueryItem.vue), on this key.

import { computed } from 'vue';
import { useRoute } from 'vue-router';

import type { DensityFilters, DensityType } from './density-overlays';
import { OVERLAY_ACTIVITIES_URL_KEY } from './map-url-keys';

import { useQueryItem } from '@/js/composables/query-item';
import constants from '@/js/constants';

// the filter `activities` of the lists: its URL key is `act`
export const activitiesField = () => constants.objectDefinitions.outing.fields.activities;

/** The activities of the query, those that exist, once each, in the order of the filters of the lists */
export function overlayActivities(query: Record<string, unknown>): string[] {
  const value = query[OVERLAY_ACTIVITIES_URL_KEY];
  const asked = String(Array.isArray(value) ? value[0] : (value ?? ''))
    .split(',')
    .map((activity) => activity.trim());
  return constants.activities.filter((activity) => asked.includes(activity));
}

/** The filters of the two overlays (`act`, comma separated, as the listings take it), `null` when there is no activity */
export function overlayActivityFilters(activities: string[]): Record<DensityType, DensityFilters> {
  const filters = activities.length ? { act: activities.join(',') } : null;
  return { outing: filters, route: filters };
}

/** The selection of the activities, read from and written to the URL (the page is replaced, not added to the history) */
export function useOverlayActivities() {
  const route = useRoute();
  const { value } = useQueryItem(activitiesField, { key: () => OVERLAY_ACTIVITIES_URL_KEY });
  const activities = computed(() => overlayActivities(route.query));

  return {
    activities,
    remove: (activity: string) => (value.value = activities.value.filter((other) => other !== activity)),
    clear: () => (value.value = []),
  };
}
