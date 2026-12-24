// The panorama and the peaks seen in it, computed in a worker (panorama.worker.ts), kept between two panoramas so that
// it keeps the terrain tiles it decoded; in the page where there is no worker (tests). The panorama first, the peaks
// after: they come from the API while the terrain is read.

import {
  computePanorama,
  type Panorama,
  type PanoramaOptions,
  type Peak,
  type SeenPeak,
  seenPeaks as seenPeaksIn,
  type SeenTrack,
  seenTrack as seenTrackIn,
} from './panorama';
import { type CameraTerrain, cameraTerrainOf } from './panorama-draw';
import { type ShadeTheme, terrainSheet, type TerrainSheet } from './panorama-shade';
import type { WorkerRequest } from './panorama.worker';

type Pending = {
  resolve: (result: never) => void;
  reject: (error: Error) => void;
  onProgress?: (done: number) => void;
};

let worker: Worker | null = null;
let lastId = 0;
const pending = new Map<number, Pending>();
// without a worker: the last panorama, for its peaks
let last: Panorama | null = null;
let lastAsked = 0;

function getWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  if (!worker) {
    worker = new Worker(new URL('./panorama.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (event: MessageEvent<{ id: number; result?: unknown; error?: string; progress?: number }>) => {
      const { id, result, error, progress } = event.data;
      const request = pending.get(id);
      if (!request) return;
      if (progress !== undefined) {
        request.onProgress?.(progress);
        return;
      }
      pending.delete(id);
      if (error !== undefined) request.reject(new Error(error));
      else request.resolve(result as never);
    };
    worker.onerror = (event) => {
      pending.forEach(({ reject }) => reject(new Error(event.message)));
      pending.clear();
      worker?.terminate();
      worker = null;
    };
  }
  return worker;
}

type Request = WorkerRequest extends infer R ? (R extends { id: number } ? Omit<R, 'id'> : never) : never;

function ask<T>(target: Worker, request: Request, onProgress?: (done: number) => void): Promise<T> {
  const id = ++lastId;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve: resolve as (result: never) => void, reject, onProgress });
    target.postMessage({ ...request, id });
  });
}

async function computeHere(options: PanoramaOptions, onProgress?: (done: number) => void): Promise<Panorama> {
  const asked = ++lastAsked;
  const panorama = await computePanorama(options, onProgress);
  // an older one finishing later does not replace the newest
  if (asked === lastAsked) last = panorama;
  return panorama;
}

/** The panorama from [lon, lat] */
export async function requestPanorama(options: PanoramaOptions): Promise<Panorama> {
  const target = getWorker();
  if (target) return ask<Panorama>(target, { type: 'panorama', options });
  return computeHere(options);
}

/**
 * The skyline and the ridge lines from [lon, lat] (the camera view): the panorama kept in the worker for the peaks and
 * the lines, only those copied out of it; the share of the work done told to `onProgress` as it goes
 */
export async function requestSkyline(
  options: PanoramaOptions,
  onProgress?: (done: number) => void
): Promise<CameraTerrain> {
  const target = getWorker();
  if (target) return ask<CameraTerrain>(target, { type: 'panorama', options, skyline: true }, onProgress);
  return cameraTerrainOf(await computeHere(options, onProgress));
}

/** The peaks of `peaks` seen in the last panorama; with `hidden`, all of them, those hidden said so */
export async function requestSeenPeaks(peaks: Peak[], hidden = false): Promise<SeenPeak[]> {
  const target = getWorker();
  if (target) return ask<SeenPeak[]>(target, { type: 'peaks', peaks, hidden });
  return last ? seenPeaksIn(last, peaks, undefined, hidden) : [];
}

/** The points of a line (longitudes and latitudes one after the other) seen from the last panorama, null without one */
export async function requestSeenTrack(points: Float64Array): Promise<SeenTrack | null> {
  const target = getWorker();
  if (target) return ask<SeenTrack | null>(target, { type: 'track', points });
  return last ? seenTrackIn(last, points) : null;
}

/** The last panorama shaded in the colours of `theme` (the drawing of the camera view), null without one */
export async function requestTerrainSheet(theme: ShadeTheme): Promise<TerrainSheet | null> {
  const target = getWorker();
  if (target) return ask<TerrainSheet | null>(target, { type: 'sheet', theme });
  return last && terrainSheet(last, theme);
}
