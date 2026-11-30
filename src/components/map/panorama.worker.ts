// The panorama computed out of the page (panorama-client.ts): a few seconds of work on a phone. It keeps the last one,
// to find the peaks seen in it once they come (they are asked to the API meanwhile).

import { computePanorama, type Panorama, type PanoramaOptions, type Peak, seenPeaks } from './panorama';

export type WorkerRequest =
  { id: number; type: 'panorama'; options: PanoramaOptions } | { id: number; type: 'peaks'; peaks: Peak[] };

let last: Panorama | null = null;
// the newest panorama asked: an older one can finish later, it does not replace it
let newest = 0;

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  try {
    if (request.type === 'panorama') {
      newest = request.id;
      const panorama = await computePanorama(request.options);
      if (request.id === newest) last = panorama;
      // copied, not handed over: the worker keeps it for the peaks
      self.postMessage({ id: request.id, result: panorama });
    } else {
      self.postMessage({ id: request.id, result: last ? await seenPeaks(last, request.peaks) : [] });
    }
  } catch (error) {
    self.postMessage({ id: request.id, error: String(error) });
  }
};
