// The service worker keeps a tile under one key, whatever server the map asked (OpenLayers and MapLibre pick theirs each
// their way), and the download asks that key (offline-assets.ts, saved-assets.ts).
// Imports nothing: the service worker loads it, and has no window for the config of the pages
// - OpenTopoMap: read through our cache since 15/12/2026 (v6-docker-compose, docs/reference/opentopomap-tiles.md), its
//   former servers a, b and c have the same key;
// - SwissTopo serves the same tile from wmts10 to wmts14 (map-layers.ts): wmts10 is its key
export const OPENTOPOMAP_TILES = 'https://media.camptocamp.org/opentopomap/';
const OPENTOPOMAP_SERVER = /^https:\/\/[abc]\.tile\.opentopomap\.org\//;
const SWISSTOPO_SERVER = /^https:\/\/wmts1[0-4]\.geo\.admin\.ch\//;
export const tileCacheKey = (url: string) =>
  url.replace(OPENTOPOMAP_SERVER, OPENTOPOMAP_TILES).replace(SWISSTOPO_SERVER, 'https://wmts10.geo.admin.ch/');

// Where an OpenTopoMap tile of the former caches is (saved-assets.ts LEGACY_TILES_CACHE): under the letter OpenLayers
// picked, a, b or c. The copy of the documents saved before to the cache of saved-assets.ts looks there too, so they
// keep their whole map. The tiles saved under the a key since move to the key now, once (moveToTileKeys); until then
// keptAsset finds them there too
// ponytail: remove this after 2027-06-15, with moveToTileKeys (the former caches go after 2027-02-17)
export const formerTileKeys = (key: string) =>
  key.startsWith(OPENTOPOMAP_TILES)
    ? ['a', 'b', 'c'].map((s) => key.replace(OPENTOPOMAP_TILES, `https://${s}.tile.opentopomap.org/`))
    : [];
