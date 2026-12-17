import { beforeEach, describe, expect, it } from 'vitest';

import { fakeHost } from './overlay-test-utils';
import { yetiOverlays } from './yeti-overlays';

import type { MapAnchors } from '@/components/map/map-extension';
import { FakeMap, resetMocks } from '@/components/map/maplibre-mock';

const anchors: MapAnchors = { overlays: 'filter-outline', lines: 'documents', points: 'points', top: undefined };

beforeEach(resetMocks);

describe('yetiOverlays', () => {
  it('stack the layers from the bottom: the coverage, the bulletins, the risk, the winter routes, the route', () => {
    const map = new FakeMap({
      container: document.createElement('div'),
      style: {
        version: 8,
        sources: {},
        layers: ['filter-outline', 'documents', 'points'].map((id) => ({ id, type: 'line', source: 's' })),
      },
    } as never);
    const host = fakeHost();
    for (const overlay of yetiOverlays((text) => text)) overlay.add(map as never, anchors, host);

    const ids = map.style.layers.map((layer) => layer.id);
    const first = (prefix: string) => ids.findIndex((id) => id.startsWith(prefix));
    const last = (prefix: string) => ids.findLastIndex((id) => id.startsWith(prefix));
    expect(last('yeti-coverage')).toBeLessThan(first('yeti-bulletins'));
    // the regions of the bulletins and their outlines under the whole risk: its image, its extent and its edge
    for (const id of ['neutral', 'neutral-line', 'rated', 'rated-line'])
      expect(ids.indexOf(`yeti-bulletins-${id}`)).toBeLessThan(ids.indexOf('yeti-risk'));
    // their diamonds are symbols, at the places of the points: over the risk, still readable
    expect(ids.indexOf('yeti-bulletins-diamonds')).toBeGreaterThan(ids.indexOf('yeti-extent-edge'));
    expect(ids.indexOf('yeti-extent-edge')).toBeLessThan(first('yeti-winter'));
    // all of them under the layers of the documents
    expect(ids.indexOf('yeti-extent-edge')).toBeLessThan(ids.indexOf('filter-outline'));
    for (const overlay of yetiOverlays((text) => text)) overlay.remove();
  });
});
