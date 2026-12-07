// The search of a place to recenter the map on (Photon, MapPlaceSearch.vue), for the owner of the map
import { ref } from 'vue';

import { MIN_ZOOM_LEVEL, type MapShell } from './use-map-shell';

import photon from '@/js/apis/photon';
import { useGlobalProperties } from '@/js/composables/global-properties';
import type { Extent } from '@/js/geo/projection';

// a place found by Photon, to recenter the map on
export type PhotonFeature = {
  geometry: { coordinates: number[] };
  properties: Record<string, string | undefined> & { extent?: number[] };
};

export type PlaceSearch = ReturnType<typeof usePlaceSearch>;

export function usePlaceSearch(
  shell: Pick<MapShell, 'map'>,
  options: {
    // the map moved to the place chosen (the owner no longer fits its documents)
    onRecenter?: () => void;
  } = {}
) {
  const { $language } = useGlobalProperties();
  // the answer of Photon, filled when it comes
  const propositions = ref<{ data?: { features: PhotonFeature[] } | null } | null>(null);
  const shown = ref(false);

  // the places near the centre of the map first
  function search(query: string) {
    const map = shell.map();
    if (map && query?.length >= 3) {
      const { lng, lat } = map.getCenter();
      propositions.value = photon.getPropositions(query, $language.current!, [lng, lat]);
      shown.value = true;
    } else {
      shown.value = false;
    }
  }

  // https://github.com/c2corg/v6_ui/blob/c9962a6c3bac0670eab732d563f9f480379f84d1/c2corg_ui/static/js/map/search.js#L194
  function recenterOn(item: PhotonFeature) {
    options.onRecenter?.();
    const extent = item.properties.extent;
    if (extent) {
      // from W N E S to W S E N
      const bounds: Extent = [extent[0], Math.min(extent[1], extent[3]), extent[2], Math.max(extent[1], extent[3])];
      shell.map()?.fitBounds(bounds, { maxZoom: MIN_ZOOM_LEVEL, padding: 0, duration: 0 });
    } else {
      shell.map()?.jumpTo({ center: item.geometry.coordinates as [number, number], zoom: 15 });
    }
    shown.value = false;
  }

  return { propositions, shown, search, recenterOn };
}
