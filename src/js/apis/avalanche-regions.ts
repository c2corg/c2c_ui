/*
 * The EAWS micro-regions, from the c2c API (avalanche-bulletin-service.ts#getRegionPolygons): a single, shared fetch, read
 * by the map layer (bulletins-overlay.ts) and by bulletin-regions.ts (which regions a route or an outing
 * crosses). Fetched once, not re-fetched while panning the map (see getRegionPolygons' doc): one promise per language,
 * reused by every caller.
 */
import { booleanIntersects as turfBooleanIntersects } from '@turf/boolean-intersects';
import type { Feature as GeoJsonFeature, Geometry as GeoJsonGeometry } from 'geojson';

import avalancheBulletins, { type AvalancheRegionProperties } from '@/js/apis/avalanche-bulletin-service';
import { useLanguageStore } from '@/stores/language';

type RegionFeature = GeoJsonFeature<GeoJsonGeometry, AvalancheRegionProperties>;

const regionsByLang = new Map<string, Promise<RegionFeature[]>>();

function fetchRegions(lang: string): Promise<RegionFeature[]> {
  let promise = regionsByLang.get(lang);
  if (!promise) {
    promise = avalancheBulletins
      .getRegionPolygons(lang)
      .then((collection) => {
        if (!collection.features.length) {
          regionsByLang.delete(lang); // none (an empty database): ask again next time
        }
        return collection.features;
      })
      .catch((error: unknown) => {
        regionsByLang.delete(lang); // a transient failure must not strand every caller forever
        throw error;
      });
    regionsByLang.set(lang, promise);
  }
  return promise;
}

/** The regions as GeoJSON features (WGS84), for the maps: `id`, `name`, `country`, `provider` as properties. */
export const getRegionGeoJson = (lang = useLanguageStore().current): Promise<RegionFeature[]> => fetchRegions(lang);

// a region Turf cannot test (a null geometry, empty coordinates) must not hide the others
function regionIntersects(region: GeoJsonGeometry | null, geometry: GeoJsonGeometry): boolean {
  if (!region) return false;
  try {
    return turfBooleanIntersects(region, geometry);
  } catch {
    return false;
  }
}

/**
 * The regions intersecting a geometry (WGS84 GeoJSON, e.g. a route's buffered catchment): the EAWS micro-regions of a
 * document (bulletin-regions.ts), with the name the API gives them (what a region with no bulletin yet is called by).
 */
export async function findAvalancheRegions(
  geometry: GeoJsonGeometry,
  lang = useLanguageStore().current
): Promise<{ id: string; name?: string }[]> {
  const features = await fetchRegions(lang);
  return features
    .filter((feature) => regionIntersects(feature.geometry, geometry))
    .map((feature) => ({ id: feature.properties.id, name: feature.properties.name }));
}
