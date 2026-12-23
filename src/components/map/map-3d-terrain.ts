// the terrain of the 3D view, from the c2c terrain tiles (v6-docker-compose TERRAIN_BUCKET.md).
// Plain z/x/y tiles, served by the HAProxy VMs from three PMTiles archives built from Mapterhorn and cached by
// Varnish: z12-z14 where a finer source exists (the c2c ranges and the mountains of Europe), z11 in the mountains of
// the world, z0-z10 everywhere. A tile missing at its zoom is a 404: MapLibre then draws the deepest parent it has.

import { timeoutSignal } from '@/js/timeout-signal';

// a new build goes to a new prefix: only this changes
const TILES = 'https://media.camptocamp.org/c2corg-dem/tiles/mapterhorn-0.0.13';
// where ours have none (z11 outside the mountains, z12-z14 outside Europe): Mapterhorn's own tiles, z0-z12 everywhere,
// finer where a finer source exists (https://mapterhorn.com/faq: free to use, no rate limit, CORS for all)
const FALLBACK_TILES = 'https://tiles.mapterhorn.com';
const FALLBACK_MINZOOM = 11;

/** The terrain tile z/x/y, ours or else Mapterhorn's; undefined where neither has one at this zoom */
export async function getTerrainTile(
  z: number,
  x: number,
  y: number,
  signal?: AbortSignal
): Promise<ArrayBuffer | undefined> {
  for (const tiles of z >= FALLBACK_MINZOOM ? [TILES, FALLBACK_TILES] : [TILES]) {
    const response = await fetch(`${tiles}/${z}/${x}/${y}.webp`, { signal });
    if (response.status === 404) continue;
    if (!response.ok) throw new Error(`terrain tile ${z}/${x}/${y}: HTTP ${response.status}`);
    return response.arrayBuffer();
  }
  return undefined;
}

// a tile that does not come within this time: none, as a tile that failed (its parent then), not a wait without end
const TILE_TIMEOUT = 10_000;
// the decoded terrain tiles, the most recent last, shared by the elevations of points (sampleTerrain) and the expert
// slopes (map-slopes.ts): 1 MB each. null where there is none at this zoom; a tile that failed is asked again
const bitmaps = new Map<string, Promise<ImageBitmap | null>>();
const CACHE_SIZE = 128;

/** The terrain tile z/x/y decoded, its colours as they are (the elevations), null where there is none at this zoom */
export function terrainBitmap(z: number, x: number, y: number): Promise<ImageBitmap | null> {
  const key = `${z}/${x}/${y}`;
  let tile = bitmaps.get(key);
  bitmaps.delete(key);
  tile ??= getTerrainTile(z, x, y, timeoutSignal(TILE_TIMEOUT)).then((data) =>
    data
      ? createImageBitmap(new Blob([data], { type: 'image/webp' }), {
          premultiplyAlpha: 'none',
          colorSpaceConversion: 'none',
        })
      : null
  );
  // a failed tile is asked again, unless a newer request already replaced it (this one was evicted meanwhile)
  tile.catch(() => bitmaps.get(key) === tile && bitmaps.delete(key));
  bitmaps.set(key, tile);
  if (bitmaps.size > CACHE_SIZE) bitmaps.delete(bitmaps.keys().next().value!);
  return tile;
}

// the elevations of a decoded terrain tile (terrarium: R * 256 + G + B / 256 - 32768)
type Elevations = { size: number; values: Float32Array };
const decoded = new Map<string, Promise<Elevations | null>>();

async function elevations(z: number, x: number, y: number): Promise<Elevations | null> {
  const bitmap = await terrainBitmap(z, x, y);
  if (!bitmap) return null;
  const size = bitmap.width;
  const context = new OffscreenCanvas(size, size).getContext('2d', { willReadFrequently: true })!;
  context.drawImage(bitmap, 0, 0);
  const rgba = context.getImageData(0, 0, size, size).data;
  const values = new Float32Array(size * size);
  for (let i = 0; i < values.length; i++) {
    values[i] = rgba[4 * i] * 256 + rgba[4 * i + 1] + rgba[4 * i + 2] / 256 - 32768;
  }
  return { size, values };
}

// the tile of a point at zoom z, or of a parent where the deeper zooms have no tile
async function tileAt(z: number, x: number, y: number): Promise<[number, Elevations] | null> {
  for (let zoom = z; zoom >= 0; zoom--) {
    const shift = z - zoom;
    const key = `${zoom}/${x >> shift}/${y >> shift}`;
    if (!decoded.has(key)) {
      // none where it failed (its parent then), but asked again next time, as terrainBitmap does: a failure seen while
      // the pointer moves over the map must not leave the positions placed later without elevation
      const tile: Promise<Elevations | null> = elevations(zoom, x >> shift, y >> shift).catch(() => {
        if (decoded.get(key) === tile) decoded.delete(key);
        return null;
      });
      decoded.set(key, tile);
    }
    const tile = await decoded.get(key)!;
    if (tile) return [zoom, tile];
  }
  return null;
}

/**
 * The terrain elevation at points [lon, lat], from the z12 tiles (about 20-40 m per pixel in the Alps): pairs, or
 * longitudes and latitudes one after the other in a typed array (no pair to allocate for each of thousands of points)
 */
export async function sampleTerrain(points: [number, number][] | Float64Array, zoom = 12): Promise<Float64Array> {
  const flat = points instanceof Float64Array;
  const count = flat ? points.length / 2 : points.length;
  const result = new Float64Array(count).fill(NaN);
  // each point on the world (0 to 1, web mercator) once, and its tile: a number for a key, not a string
  const tiles = 2 ** zoom;
  const worldX = new Float64Array(count);
  const worldY = new Float64Array(count);
  const byTile = new Map<number, number[]>();
  for (let i = 0; i < count; i++) {
    const lon = flat ? points[2 * i] : points[i][0];
    const lat = flat ? points[2 * i + 1] : points[i][1];
    const sin = Math.sin((lat * Math.PI) / 180);
    const wx = (lon + 180) / 360;
    const wy = 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI);
    worldX[i] = wx;
    worldY[i] = wy;
    // off the grid of the tiles (beyond 85° of latitude, or a longitude out of range): no height, and not under the
    // key of another tile
    const [x, y] = [Math.floor(wx * tiles), Math.floor(wy * tiles)];
    if (!(x >= 0 && x < tiles && y >= 0 && y < tiles)) continue;
    const key = x * tiles + y;
    const indices = byTile.get(key);
    if (indices) indices.push(i);
    else byTile.set(key, [i]);
  }
  await Promise.all(
    [...byTile].map(async ([key, indices]) => {
      const found = await tileAt(zoom, Math.floor(key / tiles), key % tiles);
      if (!found) return;
      const [z, { size, values }] = found;
      const scale = 2 ** z;
      for (const i of indices) {
        // bilinear, between pixel centres
        const sx = worldX[i] * scale;
        const sy = worldY[i] * scale;
        const px = Math.min(Math.max((sx - Math.floor(sx)) * size - 0.5, 0), size - 1.001);
        const py = Math.min(Math.max((sy - Math.floor(sy)) * size - 0.5, 0), size - 1.001);
        const x0 = Math.floor(px);
        const y0 = Math.floor(py);
        const fx = px - x0;
        const fy = py - y0;
        const k = y0 * size + x0;
        result[i] =
          (values[k] * (1 - fx) + values[k + 1] * fx) * (1 - fy) +
          (values[k + size] * (1 - fx) + values[k + size + 1] * fx) * fy;
      }
    })
  );
  return result;
}

export const terrainSource = {
  type: 'raster-dem' as const,
  tiles: [`${TILES}/{z}/{x}/{y}.webp`],
  encoding: 'terrarium' as const,
  tileSize: 512,
  maxzoom: 14,
  attribution:
    '<a href="https://mapterhorn.com/attribution" target="_blank" rel="noreferrer noopener">© Mapterhorn</a>',
};
