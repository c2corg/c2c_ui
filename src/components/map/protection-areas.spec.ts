import { describe, expect, it } from 'vitest';

import { areasCrossed, biodivFeature, type BiodivResult } from './protection-areas';

import { fromLonLat } from '@/js/geo/projection';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

const square = (id: number, lon: number, extra: Partial<BiodivResult> = {}): BiodivResult => ({
  id,
  name: `area ${id}`,
  description: '',
  info_url: '',
  kml_url: '',
  period: [],
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [lon, 45],
        [lon + 0.01, 45],
        [lon + 0.01, 45.01],
        [lon, 45.01],
        [lon, 45],
      ],
    ],
  },
  ...extra,
});
const waypoint = {
  type: 'w',
  geometry: { geom: JSON.stringify({ type: 'Point', coordinates: fromLonLat([6.005, 45.005]) }) },
} as C2cDocument;

describe('biodivFeature', () => {
  it('tells what the map draws, and what the card says', () => {
    const feature = biodivFeature(square(1, 6, { practices: [3], info_url: 'https://example.org' }));
    expect(feature.properties).toMatchObject({ aerial: true, large: false });
    expect(JSON.parse(feature.properties!.biodivData)).toMatchObject({
      source: 'biodivsports',
      title: 'area 1',
      infoUrl: 'https://example.org',
      rules: [],
    });
  });
});

describe('areasCrossed', () => {
  const results = [square(1, 6), square(2, 7)];
  const view = [6.9, 44.9, 7.1, 45.1] as [number, number, number, number];

  it('keeps those of the point of the document, with how far they are', () => {
    expect(areasCrossed(results, waypoint, view, false)).toMatchObject([{ id: 1, distance: 0, aerial: false }]);
  });

  it('keeps those of the view without a located document', () => {
    expect(areasCrossed(results, undefined, view, false)).toMatchObject([{ id: 2, distance: null }]);
  });
});
