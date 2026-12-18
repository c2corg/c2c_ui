import { beforeEach, describe, expect, it } from 'vitest';

import { fakeHost } from './overlay-test-utils';
import { yetiOverlays } from './yeti-overlays';

import type { MapAnchors } from '@/components/map/map-extension';
import { FakeMap, resetMocks } from '@/components/map/maplibre-mock';

const anchors: MapAnchors = { overlays: 'filter-outline', lines: 'documents', points: 'points', top: undefined };

beforeEach(resetMocks);

describe('yetiOverlays', () => {
  it('stack the layers from the bottom: the coverage, the risk, the bulletins, the winter routes, the route', () => {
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
    expect(last('yeti-coverage')).toBeLessThan(ids.indexOf('yeti-risk'));
    // the whole risk (image, extent, edge) before the regions of the bulletins: the image is multiplied onto what is under it
    expect(ids.indexOf('yeti-extent-edge')).toBeLessThan(first('yeti-bulletins'));
    expect(ids.indexOf('yeti-extent-edge')).toBeLessThan(first('yeti-winter'));
    // all of them under the layers of the documents
    expect(ids.indexOf('yeti-extent-edge')).toBeLessThan(ids.indexOf('filter-outline'));
    for (const overlay of yetiOverlays((text) => text)) overlay.remove();
  });
});
