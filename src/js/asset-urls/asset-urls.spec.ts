import { describe, expect, it } from 'vitest';

import { findAvalancheProblemUrl } from './avalanche-problems';
import { boxUrl } from './boxes';
import { flagUrl } from './flags';
import { createAssetLookup } from './helpers';
import { itinevertBanners } from './itinevert-banners';
import { layerUrl } from './layers';
import { trackingUrl } from './tracking';
import { yetiLayerUrl } from './yeti-layers';
import { yetiLegendUrl } from './yeti-legends';

describe('asset urls', () => {
  it.each([
    ['boxes', boxUrl, 'bus.svg'],
    ['flags', flagUrl, 'fr.svg'],
    ['layers', layerUrl, 'opentopomap.jpg'],
    ['tracking', trackingUrl, 'strava.png'],
    ['yeti/layers', yetiLayerUrl, 'avalanche.jpg'],
    ['yeti/legends', yetiLegendUrl, 'winter-route-icon1.png'],
  ])('returns the url of %s/%s', (_folder, lookup, fileName) => {
    const url = lookup(fileName);

    expect(url).toEqual(expect.any(String));
    expect(url).toContain(fileName.replace(/\.\w+$/, ''));
  });

  it('throws on a missing image, as the webpack require() did', () => {
    // the yeti layers rely on it to fall back to no background image
    expect(() => yetiLayerUrl('missing.jpg')).toThrow("Cannot find image 'yeti/layers/missing.jpg'");
    expect(() => yetiLayerUrl(undefined as unknown as string)).toThrow();
  });

  it('does not mix up folders that contain the same file name', () => {
    expect(layerUrl('ign.jpg')).not.toBe(yetiLayerUrl('ign.jpg'));
  });

  it('finds an avalanche problem icon, or nothing', () => {
    expect(findAvalancheProblemUrl('new_snow.png')).toEqual(expect.any(String));
    expect(findAvalancheProblemUrl('missing.png')).toBeUndefined();
  });
});

describe('createAssetLookup', () => {
  const { assetUrl, findAssetUrl } = createAssetLookup('some/folder', {
    '/src/assets/img/some/folder/a.png': '/a-hash.png',
    '/src/assets/img/some/folder/b.svg': '/b-hash.svg',
  });

  it('indexes the urls by file name', () => {
    expect(assetUrl('a.png')).toBe('/a-hash.png');
    expect(findAssetUrl('b.svg')).toBe('/b-hash.svg');
  });

  it('throws or returns undefined on a missing image', () => {
    expect(() => assetUrl('c.png')).toThrow("Cannot find image 'some/folder/c.png'");
    expect(findAssetUrl('c.png')).toBeUndefined();
  });
});

describe('itinevertBanners', () => {
  it('lists every banner image', () => {
    expect(itinevertBanners).toHaveLength(12);
    itinevertBanners.forEach((url) => expect(url).toEqual(expect.any(String)));
  });
});
