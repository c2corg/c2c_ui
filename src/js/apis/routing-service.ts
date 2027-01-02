// The way between two places along the paths of OpenStreetMap: BRouter (https://github.com/abrensch/brouter), an open
// source engine that can be hosted, here the public server of cartes.app. Only the two positions are sent.

import { HttpClient } from '@/js/apis/http';
import { distance } from '@/js/geo/geometry';
import { EMPTY_GEOMETRY, normalizePosition, simplify } from '@/js/geo/track-edit/track-ops';

type RoutingAnswer = { features?: { geometry?: { type?: string; coordinates?: number[][] } }[] };

// a mountain hiker: the marked and unmarked paths, up to T6, before the roads
const PROFILE = 'hiking-mountain';
// a straight line is already drawn: no use in an answer that comes much later
const TIMEOUT = 15000;
// further apart, the next position drawn is not the next place of the walk: the engine would work a lot for nothing
const MAX_DISTANCE = 50000;
// about 10 cm
const DECIMALS = 6;
// the paths have a position every 10 to 15 m: only those that matter (m), as each one can then be moved by hand
const TOLERANCE = 5;

class RoutingService {
  private http = new HttpClient({ baseURL: 'https://serveur.cartes.app' });

  /** The positions of the way ([longitude, latitude]), or null when there is none */
  findPath = async (from: number[], to: number[], signal?: AbortSignal): Promise<number[][] | null> => {
    if (distance(from, to) > MAX_DISTANCE) return null;
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal?.addEventListener('abort', abort);
    const timer = setTimeout(abort, TIMEOUT);
    try {
      const { data } = await this.http.get<RoutingAnswer>('/brouter', {
        params: {
          lonlats: [from, to]
            .map((position) =>
              position
                .slice(0, 2)
                .map((value) => value.toFixed(DECIMALS))
                .join(',')
            )
            .join('|'),
          profile: PROFILE,
          alternativeidx: 0,
          format: 'geojson',
        },
        signal: controller.signal,
      });
      const geometry = data?.features?.[0]?.geometry;
      const positions = geometry?.coordinates;
      // the answer of another server: its type says nothing of what it holds
      const valid = (position: number[]) => Number.isFinite(position?.[0]) && Number.isFinite(position?.[1]);
      if (geometry?.type !== 'LineString' || !Array.isArray(positions) || positions.length < 2) return null;
      if (!positions.every(valid)) return null;
      const lines = [positions.map(([lon, lat]) => normalizePosition([lon, lat]))];
      const span = { line: 0, start: 0, end: positions.length - 1 };
      return simplify({ ...EMPTY_GEOMETRY, lines }, span, TOLERANCE).lines[0].map(([lon, lat]) => [lon, lat]);
    } catch {
      // no path near one of the places (400), the engine or the network down
      return null;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
  };
}

export default new RoutingService();
