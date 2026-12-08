/*
 * The pointer on the track of an outing on the map (C2cMap), on the track itself or on one of its time labels
 * (track-times.ts): the profiles of the track (ElevationProfile on the outing page, StatisticsChart on its statistics
 * page) put their cursor on the point under it, which they show on the map in turn ('elevation_profile' events).
 */
import { onBeforeUnmount, onMounted } from 'vue';

import bus from '@/js/event-bus';
import { pointTime } from '@/js/geo/track-time';

const EVENT = 'map_track_cursor';

/** Where the pointer is on the track (EPSG:3857), and the time of the label hovered; null once it left it */
export type MapTrackCursor = { coord: number[]; time?: number } | null;

export function emitMapTrackCursor(cursor: MapTrackCursor) {
  bus.emit(EVENT, cursor ? { action: 'move', ...cursor } : { action: 'end' });
}

/**
 * The index of the point of the track (EPSG:3857, [x, y, elevation?, time?]) of that time when given (a place passed
 * twice has two of them), else the nearest one to the place
 */
export function nearestTrackPoint(coords: number[][], coord: number[], time?: number): number {
  const byTime = time !== undefined && coords.some((point) => pointTime(point) !== null);
  let nearest = 0;
  let best = Infinity;
  coords.forEach((point, i) => {
    const pointSeconds = byTime ? pointTime(point) : null;
    if (byTime && pointSeconds === null) return;
    const gap = byTime ? Math.abs(pointSeconds! - time) : (point[0] - coord[0]) ** 2 + (point[1] - coord[1]) ** 2;
    if (gap < best) {
      best = gap;
      nearest = i;
    }
  });
  return nearest;
}

/**
 * While the component is mounted, the pointer on the track of the map: show(index) of the point of the track under it,
 * hide() once it left the track
 */
export function useMapTrackCursor(coords: () => number[][], show: (index: number) => void, hide: () => void) {
  const listener = (event: unknown) => {
    const { action, coord, time } = event as { action: string; coord?: number[]; time?: number };
    const points = coords();
    if (action === 'move' && coord && points.length) show(nearestTrackPoint(points, coord, time));
    else hide();
  };
  onMounted(() => bus.on(EVENT, listener));
  onBeforeUnmount(() => bus.off(EVENT, listener));
}
