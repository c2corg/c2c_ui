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
// a refresh is given up after this: fetch has no timeout, and a stalled request would hold back the next ones
const REFRESH_DEADLINE = 30 * 1000;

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
  async function loadLatest(signal = aborter.signal) {
    try {
      const days = await avalancheBulletins.getLatestDays(signal);
      if (signal.aborted) return;
      latest.value = days;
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

  async function loadSnow(signal = aborter.signal) {
    const today = parisDay();
    try {
      const days = await avalancheBulletins.getSnowDays(addDays(today, -SNOW_DAYS), today, signal);
      if (signal.aborted) return;
      snow.value = days;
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
    // aborted by the deadline, or with the rest on unmount
    const deadline = new AbortController();
    const abort = () => deadline.abort();
    aborter.signal.addEventListener('abort', abort);
    const timer = setTimeout(abort, REFRESH_DEADLINE);
    refreshing = Promise.all([loadLatest(deadline.signal), loadSnow(deadline.signal)]).finally(() => {
      clearTimeout(timer);
      aborter.signal.removeEventListener('abort', abort);
      refreshing = undefined;
    });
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
