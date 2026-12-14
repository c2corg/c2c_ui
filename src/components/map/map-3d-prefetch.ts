// the tiles of the flyover (MapFlyover.vue), fetched before the camera gets there: the browser keeps them in its HTTP
// cache, where MapLibre finds them when it asks for them. The tiles of a camera are those MapLibre would load for it:
// coveringTiles on that camera, projected by the camera of the map. MapLibre exports none of it: the browser test
// e2e/map-3d.spec.ts tells when a release changes it (6.19 removed the transform this read before, and the prefetch
// stopped without a word).
import { type CameraOptions, LngLat, type Map as MapLibreMap, type OverscaledTileID } from 'maplibre-gl';

import { NO_BLANK } from './map-layers';

/** A tile to fetch, needed when the camera is at the distance `at` along the track; plain: asked as fetch() does */
export type TileRequest = { url: string; at: number; plain?: boolean };
export type TileUrl = Omit<TileRequest, 'at'>;

// what coveringTiles reads of a source (RasterTileSource, RasterDEMTileSource)
type TiledSource = {
  tiles?: string[];
  tileSize: number;
  minzoom: number;
  maxzoom: number;
  roundZoom?: boolean;
  scheme?: string;
  hasTile?: (tileID: OverscaledTileID) => boolean;
  calculateTileZoom?: unknown;
};
export type PrefetchSource = { source: TiledSource; terrain: boolean };

// the state of the camera of MapLibre (6.19+), the part changed here: not exported
type CameraView = {
  center: LngLat;
  zoom: number;
  elevation: number;
  bearingInRadians: number;
  pitchInRadians: number;
};
// the camera of MapLibre (map._camera, 6.19+): not exported, the part used here
type MapLibreCamera = {
  // what the camera is projected with (projection, world coordinates): what coveringTiles reads with the camera
  context: object;
  // the state of the camera as the map draws it (with the elevation of the terrain under it)
  _viewAsDrawn(): CameraView;
  // a state of the camera projected as the map would draw it
  _projectState(view: CameraView): object;
};

const radians = (degrees: number) => (degrees * Math.PI) / 180;

const RASTER_LAYERS = new Set(['raster', 'hillshade', 'color-relief']);

/** The sources of the tiles the map draws now: the visible raster layers, and the terrain */
export function visibleTileSources(map: MapLibreMap): PrefetchSource[] {
  const ids = new Map<string, boolean>();
  for (const id of map.getLayersOrder()) {
    const layer = map.getLayer(id);
    if (!layer?.source || !RASTER_LAYERS.has(layer.type) || map.getLayoutProperty(id, 'visibility') === 'none')
      continue;
    ids.set(layer.source, false);
  }
  const terrain = map.getTerrain()?.source;
  if (terrain) ids.set(terrain, true);
  return [...ids]
    .map(([id, terrain]) => ({ source: map.getSource(id) as unknown as TiledSource | undefined, terrain }))
    .filter((entry): entry is PrefetchSource => !!entry.source?.tiles?.length);
}

/** The URLs of the tiles MapLibre would load for this camera, null when the map does not allow it to be known */
export function tileUrls(map: MapLibreMap, camera: CameraOptions, sources: PrefetchSource[]): TileUrl[] | null {
  const inner = (map as unknown as { _camera?: Partial<MapLibreCamera> })._camera;
  if (
    typeof inner?._viewAsDrawn !== 'function' ||
    typeof inner._projectState !== 'function' ||
    !inner.context ||
    !camera.center ||
    camera.zoom === undefined
  )
    return null;
  const drawn = inner._viewAsDrawn();
  const view: CameraView = {
    ...drawn,
    center: LngLat.convert(camera.center),
    zoom: camera.zoom,
    bearingInRadians: radians(camera.bearing ?? 0),
    pitchInRadians: radians(camera.pitch ?? 0),
    elevation: camera.elevation ?? drawn.elevation,
  };
  // what map.coveringTiles reads: the camera projected, and its context
  const moved = { _camera: { projectedCamera: inner._projectState(view), context: inner.context } };
  const terrain = (map as unknown as { terrain?: unknown }).terrain;
  const pixelRatio = map.getPixelRatio();
  const urls: TileUrl[] = [];
  for (const { source, terrain: forTerrain } of sources) {
    // as the tile manager of MapLibre asks them (TileManager.update)
    const ids = map.coveringTiles.call(moved, {
      tileSize: source.tileSize,
      minzoom: source.minzoom,
      maxzoom: source.maxzoom,
      roundZoom: forTerrain ? false : source.roundZoom,
      terrain,
      calculateTileZoom: source.calculateTileZoom,
    } as Parameters<MapLibreMap['coveringTiles']>[0]);
    for (const id of ids) {
      if (source.hasTile && !source.hasTile(id)) continue;
      const url = id.canonical.url(source.tiles!, pixelRatio, source.scheme);
      // the tiles of the protocol of map-3d-layers.ts: it fetches them over https, as fetch() does
      urls.push(
        url.startsWith(`${NO_BLANK}://`) ? { url: url.replace(`${NO_BLANK}://`, 'https://'), plain: true } : { url }
      );
    }
  }
  return urls;
}

/**
 * A tile in the HTTP cache: asked as MapLibre asks it (the accept header of its images, which a server may vary on),
 * and read to the end
 */
export async function fetchTile({ url, plain }: TileRequest, signal: AbortSignal, urgent: boolean): Promise<void> {
  const response = await fetch(url, {
    signal,
    ...(plain ? {} : { headers: { accept: 'image/webp,*/*' } }),
    priority: urgent ? 'auto' : 'low',
  });
  await response.arrayBuffer();
}

/**
 * The tiles of the cameras ahead, fetched in the order of the track, a few at a time, from the camera to a horizon: not
 * the whole track at once, the tiles behind the camera dropped
 */
export class TilePrefetcher {
  private queue: TileRequest[] = [];
  private seen = new Set<string>();
  private inFlight = new Set<TileRequest>();
  private position = 0;
  private horizon = Infinity;
  private urgentUntil = -Infinity;
  private controller = new AbortController();
  private waiters: { at: number; resolve: () => void }[] = [];
  loaded = 0;
  failed = 0;

  constructor(
    private readonly fetchTile: (request: TileRequest, signal: AbortSignal, urgent: boolean) => Promise<unknown>,
    private readonly concurrency = 6
  ) {}

  /** Tiles to fetch; those already asked are not asked again */
  add(requests: TileRequest[]): void {
    // once each, also within a batch; not those behind the camera already, which would hide the same tile further on
    const added = requests.filter(({ url, at }) => at >= this.position && !this.seen.has(url) && !!this.seen.add(url));
    if (!added.length) return;
    this.queue.push(...added);
    this.queue.sort((a, b) => a.at - b.at);
    this.pump();
  }

  /** The camera is at `position`: the tiles up to `horizon` are fetched, those before `urgentUntil` first */
  window(position: number, horizon: number, urgentUntil = -Infinity): void {
    this.position = position;
    this.horizon = horizon;
    this.urgentUntil = urgentUntil;
    this.pump();
  }

  /** When the tiles asked up to `at` are fetched, or after `timeout` milliseconds */
  ready(at: number, timeout: number): Promise<void> {
    if (!this.pendingUntil(at) || timeout <= 0) return Promise.resolve();
    return new Promise((resolve) => {
      const waiter = { at, resolve };
      this.waiters.push(waiter);
      setTimeout(() => this.release(waiter), timeout);
    });
  }

  /** The tiles asked and not fetched yet, in the queue and in flight */
  get pending(): number {
    return this.queue.length + this.inFlight.size;
  }

  stop(): void {
    this.controller.abort();
    this.queue = [];
    this.waiters.forEach(({ resolve }) => resolve());
    this.waiters = [];
  }

  private pendingUntil(at: number): boolean {
    return this.queue.some((request) => request.at <= at) || [...this.inFlight].some((request) => request.at <= at);
  }

  private release(waiter: { at: number; resolve: () => void }): void {
    this.waiters = this.waiters.filter((other) => other !== waiter);
    waiter.resolve();
  }

  private pump(): void {
    if (this.controller.signal.aborted) return;
    // behind the camera: no longer needed, but asked again when a camera ahead needs it
    while (this.queue.length && this.queue[0].at < this.position) this.seen.delete(this.queue.shift()!.url);
    while (this.inFlight.size < this.concurrency && this.queue.length && this.queue[0].at <= this.horizon) {
      const request = this.queue.shift()!;
      this.inFlight.add(request);
      this.fetchTile(request, this.controller.signal, request.at <= this.urgentUntil)
        .then(
          () => this.loaded++,
          () => this.failed++
        )
        .finally(() => {
          this.inFlight.delete(request);
          this.waiters.filter(({ at }) => !this.pendingUntil(at)).forEach((waiter) => this.release(waiter));
          this.pump();
        });
    }
    this.waiters.filter(({ at }) => !this.pendingUntil(at)).forEach((waiter) => this.release(waiter));
  }
}
