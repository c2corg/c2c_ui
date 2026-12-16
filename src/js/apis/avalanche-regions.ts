/*
 * The EAWS micro-regions, from the c2c API (avalanche-bulletin-service.ts#getRegions): a single, shared fetch, read
 * by the map layer (AvalancheBulletinsLayer.vue) and by bulletin-regions.ts (which regions a route or an outing
 * crosses). Fetched once, not re-fetched while panning the map (see getRegions' doc): one promise per language,
 * reused by every caller.
 */
import { booleanIntersects as turfBooleanIntersects } from '@turf/boolean-intersects';
import type { Feature as GeoJsonFeature, Geometry as GeoJsonGeometry } from 'geojson';
import type Feature from 'ol/Feature';
import GeoJSON from 'ol/format/GeoJSON';
import type Geometry from 'ol/geom/Geometry';

import avalancheBulletins, { type AvalancheRegionProperties } from '@/js/apis/avalanche-bulletin-service';
import { useLanguageStore } from '@/stores/language';

const geoJSON = new GeoJSON();

type RegionFeature = GeoJsonFeature<GeoJsonGeometry, AvalancheRegionProperties>;

const regionsByLang = new Map<string, Promise<RegionFeature[]>>();

function fetchRegions(lang: string): Promise<RegionFeature[]> {
  let promise = regionsByLang.get(lang);
  if (!promise) {
    promise = avalancheBulletins
      .getRegions(lang)
      .then((collection) => {
        if (!collection.features.length) {
          regionsByLang.delete(lang); // none yet (endpoint not deployed): ask again next time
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

/** The regions as GeoJSON features (WGS84), for the maps on MapLibre: `id`, `name`, `country`, `provider` as properties. */
export const getRegionGeoJson = (lang = useLanguageStore().current): Promise<RegionFeature[]> => fetchRegions(lang);

/**
 * The regions as OpenLayers features (EPSG:3857), for the map layer: `id`, `name`, `country`, `provider` kept as
 * properties.
 */
export async function getRegionFeatures(lang = useLanguageStore().current): Promise<Feature<Geometry>[]> {
  const features = await fetchRegions(lang);
  return geoJSON.readFeatures(
    { type: 'FeatureCollection', features },
    { dataProjection: 'EPSG:4326', featureProjection: 'EPSG:3857' }
  ) as Feature<Geometry>[];
}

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
