// The three requests of the page of the conditions. The danger is what the page needs: without the names or the snow, it
// is still shown, with the region ids as names.
import { onBeforeUnmount, ref, shallowRef, watch } from 'vue';

import { addDays, parisDay } from './conditions';

import avalancheBulletins, {
  type AvalancheDangerDay,
  type AvalancheDay,
  type AvalancheRegion,
} from '@/js/apis/avalanche-bulletin-service';

// 8 days, so that a window of 7 ending yesterday is whole
const SNOW_DAYS = 7;

export function useConditionsData(language: () => string) {
  const latest = shallowRef<AvalancheDangerDay[] | null>(null);
  const regions = shallowRef<AvalancheRegion[] | null>(null);
  const snow = shallowRef<AvalancheDay[] | null>(null);
  const loading = ref(true);
  const failed = ref({ latest: false, regions: false, snow: false });

  const aborter = new AbortController();
  onBeforeUnmount(() => aborter.abort());

  async function loadLatest() {
    try {
      latest.value = await avalancheBulletins.getLatestDays(aborter.signal);
      failed.value.latest = false;
    } catch {
      failed.value.latest = true;
    }
  }

  // the language of the last request of the names: an answer for another one comes too late
  let regionsLanguage = '';
  async function loadRegions() {
    const lang = language();
    regionsLanguage = lang;
    try {
      const list = await avalancheBulletins.getRegions(lang, aborter.signal);
      if (lang !== regionsLanguage) return;
      regions.value = list;
      failed.value.regions = false;
    } catch {
      if (lang === regionsLanguage) failed.value.regions = true;
    }
  }

  async function loadSnow() {
    const today = parisDay();
    try {
      snow.value = await avalancheBulletins.getSnowDays(addDays(today, -SNOW_DAYS), today, aborter.signal);
      failed.value.snow = false;
    } catch {
      failed.value.snow = true;
    }
  }

  /** Loads what is not there: all at first, what failed on a retry (the names in another language too) */
  async function load() {
    loading.value = true;
    await Promise.all([
      latest.value ? undefined : loadLatest(),
      regions.value && !failed.value.regions ? undefined : loadRegions(),
      snow.value ? undefined : loadSnow(),
    ]);
    loading.value = false;
  }

  watch(language, () => loadRegions());

  return { latest, regions, snow, loading, failed, load };
}
