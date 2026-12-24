// The panorama computed out of the page (panorama-client.ts): a few seconds of work on a phone. It keeps the last one,
// to find the peaks seen in it once they come (they are asked to the API meanwhile), and the points of a line.

import { computePanorama, type Panorama, type PanoramaOptions, type Peak, seenPeaks, seenTrack } from './panorama';
import { cameraTerrainOf } from './panorama-draw';
import { type ShadeTheme, terrainSheet } from './panorama-shade';

export type WorkerRequest =
  // skyline: its skyline and its ridge lines only (the camera view), not the terrain seen to shade it, many times
  // lighter to copy
  | { id: number; type: 'panorama'; options: PanoramaOptions; skyline?: boolean }
  // hidden: those that nearer terrain hides too, said so
  | { id: number; type: 'peaks'; peaks: Peak[]; hidden?: boolean }
  | { id: number; type: 'track'; points: Float64Array }
  // the last panorama shaded, for the drawing of the camera view
  | { id: number; type: 'sheet'; theme: ShadeTheme };

let last: Panorama | null = null;
// the newest panorama asked: an older one can finish later, it does not replace it
let newest = 0;
// the progress told when it moved by this much at least: a few dozen messages
const PROGRESS_STEP = 0.02;

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  try {
    if (request.type === 'panorama') {
      newest = request.id;
      let told = 0;
      const panorama = await computePanorama(request.options, (progress) => {
        if (progress - told < PROGRESS_STEP && progress < 1) return;
        told = progress;
        self.postMessage({ id: request.id, progress });
      });
      if (request.id === newest) last = panorama;
      // copied, not handed over: the worker keeps it for the peaks and the lines
      self.postMessage({ id: request.id, result: request.skyline ? cameraTerrainOf(panorama) : panorama });
    } else if (request.type === 'peaks') {
      self.postMessage({
        id: request.id,
        result: last ? await seenPeaks(last, request.peaks, undefined, request.hidden) : [],
      });
    } else if (request.type === 'sheet') {
      const sheet = last && terrainSheet(last, request.theme);
      // handed over: several megabytes the worker does not need
      self.postMessage({ id: request.id, result: sheet }, { transfer: sheet ? [sheet.greys.buffer] : [] });
    } else {
      const track = last ? await seenTrack(last, request.points) : null;
      self.postMessage({ id: request.id, result: track });
    }
  } catch (error) {
    self.postMessage({ id: request.id, error: String(error) });
  }
};
