// The list of the weather stations, in one request made when first needed (and again after a failure)
import { onBeforeUnmount, ref, shallowRef, type InjectionKey } from 'vue';

import { listedStations, type ListedStation } from './station-table';

import c2c from '@/js/apis/c2c';

export function useWeatherStations() {
  const stations = shallowRef<ListedStation[] | null>(null);
  const failed = ref(false);
  const loading = ref(false);
  const request = new AbortController();
  onBeforeUnmount(() => request.abort());

  function load() {
    if (loading.value || stations.value) return;
    loading.value = true;
    failed.value = false;
    c2c.getWeatherStations(request.signal).then(
      ({ data }) => {
        loading.value = false;
        // an answer that is not the one of the API (a page in the place of the route)
        if (Array.isArray(data.features)) stations.value = listedStations(data);
        else failed.value = true;
      },
      () => {
        loading.value = false;
        failed.value = !request.signal.aborted;
      }
    );
  }

  return { stations, failed, loading, load };
}

export type WeatherStationList = ReturnType<typeof useWeatherStations>;

/** The list of a page, shared by what it unfolds */
export const weatherStationList: InjectionKey<WeatherStationList> = Symbol('weather stations');
