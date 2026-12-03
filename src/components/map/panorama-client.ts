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
} from './panorama';
import type { WorkerRequest } from './panorama.worker';

let worker: Worker | null = null;
let lastId = 0;
const pending = new Map<number, { resolve: (result: never) => void; reject: (error: Error) => void }>();
// without a worker: the last panorama, for its peaks
let last: Panorama | null = null;
let lastAsked = 0;

function getWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  if (!worker) {
    worker = new Worker(new URL('./panorama.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (event: MessageEvent<{ id: number; result?: unknown; error?: string }>) => {
      const { id, result, error } = event.data;
      const request = pending.get(id);
      pending.delete(id);
      if (!request) return;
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

function ask<T>(target: Worker, request: Request): Promise<T> {
  const id = ++lastId;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve: resolve as (result: never) => void, reject });
    target.postMessage({ ...request, id });
  });
}

/** The panorama from [lon, lat] */
export async function requestPanorama(options: PanoramaOptions): Promise<Panorama> {
  const target = getWorker();
  if (target) return ask<Panorama>(target, { type: 'panorama', options });
  const asked = ++lastAsked;
  const panorama = await computePanorama(options);
  // an older one finishing later does not replace the newest
  if (asked === lastAsked) last = panorama;
  return panorama;
}

/** The peaks of `peaks` seen in the last panorama */
export async function requestSeenPeaks(peaks: Peak[]): Promise<SeenPeak[]> {
  const target = getWorker();
  if (target) return ask<SeenPeak[]>(target, { type: 'peaks', peaks });
  return last ? seenPeaksIn(last, peaks) : [];
}
