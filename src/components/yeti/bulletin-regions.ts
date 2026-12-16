import { buffer as turfBuffer } from '@turf/buffer';
import { simplify as turfSimplify } from '@turf/simplify';
import type { Feature as GeoJsonFeature, Geometry as GeoJsonGeometry, MultiPolygon, Polygon } from 'geojson';

import avalancheBulletins, { type AvalancheBulletin, type RegionRating } from '@/js/apis/avalanche-bulletin-service';
import { findAvalancheRegions } from '@/js/apis/avalanche-regions';

// the EAWS region of a document (none when the c2c API has no bulletin for it), its danger summary (null: none today)
// for an instant display before the full bulletins are fetched, and the bulletins themselves: undefined until asked,
// null while fetched
export type Region = {
  regionId: string;
  // the name the regions of the API give, for the label while there is no bulletin (or it does not name the region)
  name?: string;
  rating: RegionRating | null;
  bulletins?: AvalancheBulletin[] | null;
  failed: boolean;
};

/** The geometry of a document, as the API gives it (EPSG:3857): a track (geom_detail) or its point/outline (geom) */
export type DocumentGeometry = { geom?: string | null; geom_detail?: string | null } | null | undefined;

/**
 * The EAWS micro-regions the geometries cross (the union for several), each with today's danger summary when the c2c
 * API has one. Empty when there is no geometry, or no region. Always the current region boundaries (not the ones of a
 * past day, for an outing): `getRegions` has no "regions as of a day" parameter, and they rarely change.
 */
export async function findBulletinRegions(geometries: DocumentGeometry[]): Promise<Region[]> {
  const usable = geometries.filter((geometry) => geometry?.geom_detail || geometry?.geom);
  if (!usable.length) {
    return [];
  }

  // OpenLayers' GeoJSON format (reprojection) loaded with the zones, not in the startup bundle (#4876)
  const { default: GeoJSONFormat } = await import('ol/format/GeoJSON');
  const GeoJSON = new GeoJSONFormat();

  // turf needs WGS 84 (lon/lat) to buffer a small catchment around the geometry (a point or a line right on a
  // boundary must still match its region), the same projection the c2c API's regions are in: no need to reproject
  // back to EPSG:3857 for findAvalancheRegions
  const regionNames = new Map<string, string | undefined>();
  for (const geometry of usable) {
    const geom3857 = GeoJSON.readGeometry(JSON.parse((geometry!.geom_detail ?? geometry!.geom)!), {
      dataProjection: 'EPSG:3857',
    })!;
    const geom4326 = GeoJSON.writeGeometryObject(geom3857, {
      dataProjection: 'EPSG:4326',
      featureProjection: 'EPSG:3857',
    }) as GeoJsonGeometry;
    const buffered = turfBuffer(
      turfSimplify(geom4326, { tolerance: 0.01, highQuality: false }),
      geometry!.geom_detail ? 1 : 2,
      { units: 'kilometers' }
    ) as GeoJsonFeature<Polygon | MultiPolygon>;
    for (const { id, name } of await findAvalancheRegions(buffered.geometry)) {
      regionNames.set(id, name);
    }
  }
  if (!regionNames.size) {
    return [];
  }

  const ratings = await avalancheBulletins.getLatestRatings().catch(() => [] as RegionRating[]);
  const ratingById = new Map(ratings.map((rating) => [rating.regionId, rating]));
  return [...regionNames].map(([regionId, name]) => ({
    regionId,
    name,
    rating: ratingById.get(regionId) ?? null,
    failed: false,
  }));
}
