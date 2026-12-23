// The three requests of the page of the conditions. The danger is what the page needs: without the names or the snow, it
// is still shown, with the region ids as names. The danger and the snow are asked again once old.
import { onBeforeUnmount, ref, shallowRef, watch } from 'vue';

import { addDays, parisDay } from './conditions';

import avalancheBulletins, {
  type AvalancheDangerDay,
  type AvalancheDay,
  type AvalancheRegion,
} from '@/js/apis/avalanche-bulletin-service';

// 8 days, so that a window of 7 ending yesterday is whole
const SNOW_DAYS = 7;
// the age the danger and the snow are asked again at
const MAX_AGE = 15 * 60 * 1000;

export function useConditionsData(language: () => string) {
  const latest = shallowRef<AvalancheDangerDay[] | null>(null);
  const regions = shallowRef<AvalancheRegion[] | null>(null);
  const snow = shallowRef<AvalancheDay[] | null>(null);
  const loading = ref(true);
  const failed = ref({ latest: false, regions: false, snow: false });

  const aborter = new AbortController();
  onBeforeUnmount(() => aborter.abort());

  // when the danger was last loaded, or asked again
  let checkedAt = 0;
  async function loadLatest() {
    try {
      latest.value = await avalancheBulletins.getLatestDays(aborter.signal);
      checkedAt = Date.now();
      failed.value.latest = false;
    } catch {
      failed.value.latest = true;
    }
  }

  // the last request of the names: the answer of an earlier one comes too late
  let regionsRequest = 0;
  async function loadRegions() {
    const request = ++regionsRequest;
    try {
      const list = await avalancheBulletins.getRegions(language(), aborter.signal);
      if (request !== regionsRequest) return;
      regions.value = list;
      failed.value.regions = false;
    } catch {
      if (request === regionsRequest) failed.value.regions = true;
    }
  }

  async function loadSnow() {
    const today = parisDay();
    try {
      snow.value = await avalancheBulletins.getSnowDays(addDays(today, -SNOW_DAYS), today, aborter.signal);
      failed.value.snow = false;
    } catch {
      // figures already there are kept, without a word
      if (!snow.value) failed.value.snow = true;
    }
  }

  let refreshing: Promise<unknown> | undefined;

  /** Asks for the danger and the snow again once old, quietly: what is shown stays until, and unless, they come */
  function refresh() {
    if (loading.value || refreshing || !latest.value || Date.now() - checkedAt < MAX_AGE) return;
    // a failure is not retried before the same age
    checkedAt = Date.now();
    refreshing = Promise.all([loadLatest(), loadSnow()]).finally(() => (refreshing = undefined));
  }

  /** Loads what is not there: all at first, what failed on a retry (the names in another language too) */
  async function load() {
    loading.value = true;
    await refreshing;
    await Promise.all([
      latest.value ? undefined : loadLatest(),
      regions.value && !failed.value.regions ? undefined : loadRegions(),
      snow.value ? undefined : loadSnow(),
    ]);
    loading.value = false;
  }

  watch(language, () => loadRegions());

  return { latest, regions, snow, loading, failed, load, refresh };
}
