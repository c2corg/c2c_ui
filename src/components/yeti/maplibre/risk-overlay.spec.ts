import { flushPromises } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';

import { loadImage } from './icon-images';
import { fakeHost } from './overlay-test-utils';
import { extentDonut, riskOverlay } from './risk-overlay';
import { wpsAnswer } from './yeti-result.spec';

import type { MapAnchors } from '@/components/map/map-extension';
import { FakeMap, resetMocks } from '@/components/map/maplibre-mock';
import { useYetixStore } from '@/components/yeti/yetix';
import { fromLonLat } from '@/js/geo/projection';

// jsdom decodes no image
vi.mock('./icon-images', () => ({ loadImage: vi.fn() }));
const decoded = { decoded: true } as unknown as HTMLImageElement;

const anchors: MapAnchors = { overlays: 'filter-outline', lines: 'documents', points: 'points', top: undefined };
const newMap = () =>
  new FakeMap({
    container: document.createElement('div'),
    style: {
      version: 8,
      sources: {},
      layers: ['filter-outline', 'documents', 'points'].map((id) => ({ id, type: 'line', source: 's' })),
    },
  } as never);

beforeEach(() => {
  resetMocks();
  vi.mocked(loadImage).mockReset().mockResolvedValue(decoded);
});

describe('riskOverlay', () => {
  it('adds its layers under the overlays anchor, hidden until a risk is computed', () => {
    const map = newMap();
    riskOverlay((text) => text).add(map as never, anchors, fakeHost());
    const ids = map.style.layers.map((layer) => layer.id);
    expect(ids.slice(0, 4)).toEqual(['yeti-risk', 'yeti-extent', 'yeti-extent-edge', 'filter-outline']);
    expect(map.style.layers[0]).toMatchObject({ paint: { 'raster-layer-blend': 'multiply' } });
    expect(map.layout['yeti-risk'].visibility).toBe('none');
  });
  it('shows the button of the risk, disabled until there is one', () => {
    const Yetix = useYetixStore();
    riskOverlay((text) => text).add(newMap() as never, anchors, fakeHost());
    expect(Yetix.yetiLayersSelector[0]).toMatchObject({ title: 'Risk', checked: false, disabled: { condition: true } });
  });
  it('draws the image of the answer where it was computed, and its legend, when shown', async () => {
    const Yetix = useYetixStore();
    const map = newMap();
    riskOverlay((text) => text).add(map as never, anchors, fakeHost());

    Yetix.setYetiExtent([...fromLonLat([6.0, 44.9]), ...fromLonLat([6.4, 45.3])]);
    Yetix.setYetiData(wpsAnswer());
    await nextTick();

    await flushPromises();

    expect(loadImage).toHaveBeenCalledWith('data:image/png;base64,AAAA');
    expect(map.imageUpdates.at(-1)).toMatchObject({
      id: 'yeti-risk',
      image: decoded,
      coordinates: [
        [6.1, 45.2],
        [6.3, 45.2],
        [6.3, 45.0],
        [6.1, 45.0],
      ],
    });
    expect(Yetix.yetiOk).toBe(true);
    expect(Yetix.showYeti).toBe(true);
    expect(Yetix.yetiLegend?.items).toHaveLength(1);
    expect(map.layout['yeti-risk'].visibility).toBe('visible');
    expect(map.layout['yeti-extent'].visibility).toBe('visible');
    expect((map.data['yeti-extent'] as GeoJSON.Feature<GeoJSON.Polygon>).geometry.coordinates).toHaveLength(2);

    Yetix.setShowYeti(false);
    await nextTick();
    expect(map.layout['yeti-risk'].visibility).toBe('none');
    expect(map.layout['yeti-extent-edge'].visibility).toBe('none');
  });
  it('never gives the map a URL to fetch: the CSP of the site blocks a data: one', async () => {
    const Yetix = useYetixStore();
    const map = newMap();
    riskOverlay((text) => text).add(map as never, anchors, fakeHost());
    Yetix.setYetiData(wpsAnswer());
    await flushPromises();
    expect(map.style.sources['yeti-risk']).not.toHaveProperty('url');
    expect(map.imageUpdates).toHaveLength(1);
    expect(map.imageUpdates[0].url).toBeUndefined();
  });
  it('does not draw an image decoded after the next computation has started', async () => {
    const Yetix = useYetixStore();
    const map = newMap();
    let decode!: (image: HTMLImageElement) => void;
    vi.mocked(loadImage).mockReturnValueOnce(new Promise((resolve) => (decode = resolve)));
    riskOverlay((text) => text).add(map as never, anchors, fakeHost());
    Yetix.setYetiData(wpsAnswer());
    await nextTick();
    Yetix.setYetiData(null);
    await nextTick();
    decode(decoded);
    await flushPromises();
    expect(map.imageUpdates.map(({ image }) => image)).not.toContain(decoded);
  });
  it('shows no risk, not an empty frame, when the image cannot be decoded', async () => {
    const Yetix = useYetixStore();
    const map = newMap();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.mocked(loadImage).mockRejectedValueOnce(new Error('not an image'));
    riskOverlay((text) => text).add(map as never, anchors, fakeHost());
    Yetix.setYetiData(wpsAnswer());
    await flushPromises();
    expect(warn).toHaveBeenCalled();
    expect(Yetix.yetiOk).toBe(false);
    expect(map.layout['yeti-extent'].visibility).toBe('none');
    warn.mockRestore();
  });
  it('hides the risk while the next one is computed', async () => {
    const Yetix = useYetixStore();
    const map = newMap();
    riskOverlay((text) => text).add(map as never, anchors, fakeHost());
    Yetix.setYetiData(wpsAnswer());
    await nextTick();
    Yetix.setYetiData(null);
    await nextTick();
    expect(map.layout['yeti-risk'].visibility).toBe('none');
  });
  it('shows no risk, and no longer a risk to show, while the next one is computed', async () => {
    const Yetix = useYetixStore();
    const map = newMap();
    riskOverlay((text) => text).add(map as never, anchors, fakeHost());
    Yetix.setYetiData(wpsAnswer());
    await nextTick();
    expect(Yetix.yetiOk).toBe(true);
    Yetix.setYetiData(null);
    await nextTick();
    expect(Yetix.yetiOk).toBe(false);
    expect(Yetix.yetiLegend).toBeNull();
    // reset with a pixel given as it is, not an image that loads and could come after the next result
    expect(map.imageUpdates.at(-1)!.url).toBeUndefined();
    expect(map.imageUpdates.at(-1)!.image).toBeInstanceOf(HTMLCanvasElement);
  });
  it('does not show the previous risk again when the answer of the next one is not one', async () => {
    const Yetix = useYetixStore();
    const map = newMap();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    riskOverlay((text) => text).add(map as never, anchors, fakeHost());
    Yetix.setYetiData(wpsAnswer());
    await nextTick();
    Yetix.setYetiData(null);
    await nextTick();
    Yetix.setYetiData('<error/>');
    await nextTick();
    expect(warn).toHaveBeenCalled();
    expect(Yetix.yetiOk).toBe(false);
    expect(map.layout['yeti-risk'].visibility).toBe('none');

    // hidden and shown again: still no risk
    Yetix.setShowYeti(false);
    await nextTick();
    Yetix.setShowYeti(true);
    await nextTick();
    expect(map.layout['yeti-risk'].visibility).toBe('none');
    expect(map.imageUpdates.at(-1)!.url).toBeUndefined();
    warn.mockRestore();
  });
  it('gives the credits of the answer to the map, and takes them away with the risk', async () => {
    const Yetix = useYetixStore();
    const host = fakeHost();
    const overlay = riskOverlay((text) => text);
    overlay.add(newMap() as never, anchors, host);
    Yetix.setYetiData(wpsAnswer());
    await nextTick();
    expect(host.setAttributions).toHaveBeenLastCalledWith('yeti-risk', ['IGN']);
    Yetix.setYetiData(null);
    await nextTick();
    expect(host.setAttributions).toHaveBeenLastCalledWith('yeti-risk', []);
    Yetix.setYetiData(wpsAnswer());
    await nextTick();
    overlay.remove();
    expect(host.setAttributions).toHaveBeenLastCalledWith('yeti-risk', []);
  });
  it('follows the opacity and the blend of its button', async () => {
    const Yetix = useYetixStore();
    const map = newMap();
    riskOverlay((text) => text).add(map as never, anchors, fakeHost());
    Object.assign(Yetix.yetiLayersSelector[0], { opacity: 0.5, blendModes: false });
    await nextTick();
    expect(map.paint['yeti-risk']).toMatchObject({ 'raster-opacity': 0.5, 'raster-layer-blend': 'normal' });
  });
  it('keeps the opacity and the blend the user chose when the risk is hidden and shown again', async () => {
    const Yetix = useYetixStore();
    const map = newMap();
    riskOverlay((text) => text).add(map as never, anchors, fakeHost());
    Object.assign(Yetix.yetiLayersSelector[0], { opacity: 0.5, blendModes: false });
    await nextTick();
    Yetix.setShowYeti(false);
    await nextTick();
    Yetix.setShowYeti(true);
    await nextTick();
    expect(Yetix.yetiLayersSelector[0]).toMatchObject({ checked: true, opacity: 0.5, blendModes: false });
    expect(map.paint['yeti-risk']).toMatchObject({ 'raster-opacity': 0.5, 'raster-layer-blend': 'normal' });
  });
  it('takes all it added away, and stops following the store', async () => {
    const Yetix = useYetixStore();
    const map = newMap();
    const overlay = riskOverlay((text) => text);
    overlay.add(map as never, anchors, fakeHost());
    overlay.remove();
    expect(map.style.layers.map((layer) => layer.id)).toEqual(['filter-outline', 'documents', 'points']);
    expect(Object.keys(map.style.sources)).toEqual([]);
    Yetix.setYetiData(wpsAnswer());
    await nextTick();
    expect(map.imageUpdates).toEqual([]);
  });
});

describe('extentDonut', () => {
  it('is the area with a hole the size of the extent, a tenth of it around', () => {
    const extent = [...fromLonLat([6, 45]), ...fromLonLat([7, 46])];
    const [outer, hole] = extentDonut(extent).geometry.coordinates;
    expect(hole[0][0]).toBeCloseTo(6);
    expect(hole[2][1]).toBeCloseTo(46, 1);
    expect(outer[0][0]).toBeLessThan(6);
    expect(outer[2][0]).toBeGreaterThan(7);
  });
});
