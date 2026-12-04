import { type MaybeRefOrGetter, ref, toValue, watch } from 'vue';

import { timeZoneOf } from '@/js/time-zone';

/**
 * The time zone of a point (GeoJSON in EPSG:3857), looked up when there is one: null without point, while loading, or
 * offline when the lookup cannot be loaded (local time then).
 */
export function useTimeZone(geom: MaybeRefOrGetter<string | null | undefined>) {
  const timeZone = ref<string | null>(null);
  watch(
    () => toValue(geom),
    async (point) => {
      timeZone.value = null;
      if (!point) {
        return;
      }
      const zone = await timeZoneOf(point);
      // still the same point
      if (toValue(geom) === point) {
        timeZone.value = zone;
      }
    },
    { immediate: true }
  );
  return timeZone;
}
