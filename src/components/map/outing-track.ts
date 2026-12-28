// Whether the track of an outing is the whole outing, for the fit of the map (C2cMap.vue).
import { trackFigures } from '@/js/outing-fill';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

// the share of the figures of the outing its track must reach: they are rounded or entered by hand
const WHOLE_OUTING = 0.7;

/**
 * Whether the track of an outing covers it all, by the distance and the elevation gain of the outing: the map then fits
 * the track, not the waypoints of the linked routes, which may go much further (one day of a traverse of several). Not
 * when the track is only a part (the difficulties drawn, a recording cut short), nor when nothing tells
 */
export function isWholeOutingTrack(document: C2cDocument): boolean {
  if (document.type !== 'o' || !document.geometry?.geom_detail) return false;
  const { length_total: length, height_diff_up: heightDiffUp } = document as {
    length_total?: number | null;
    height_diff_up?: number | null;
  };
  if (!length && !heightDiffUp) return false;
  const track = trackFigures(document.geometry.geom_detail) as { length_total?: number; height_diff_up?: number };
  const shares: number[] = [];
  if (length) shares.push((track.length_total ?? 0) / length);
  // a track without elevations tells nothing of the gain
  if (heightDiffUp && track.height_diff_up !== undefined) shares.push(track.height_diff_up / heightDiffUp);
  return shares.length > 0 && shares.every((share) => share >= WHOLE_OUTING);
}
