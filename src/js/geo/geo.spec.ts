// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { decodePolyline, encodePolyline } from './polyline';
import {
  extentFromLonLat,
  extentToLonLat,
  fromLonLat,
  geometryFromLonLat,
  geometryToLonLat,
  toLonLat,
} from './projection';
import { simplify } from './simplify';

// the expected values are those of OpenLayers, which did all this before
describe('projection', () => {
  it('goes from EPSG:3857 to longitude, latitude and back, keeping the elevation and the time', () => {
    expect(toLonLat([650000, 5700000, 1200.5, 1600000000])).toEqual([
      5.839049346776889, 45.496330778681, 1200.5, 1600000000,
    ]);
    const [x, y, z] = fromLonLat([5.839049346776889, 45.496330778681, 1200.5]);
    expect(x).toBeCloseTo(650000, 6);
    expect(y).toBeCloseTo(5700000, 6);
    expect(z).toBe(1200.5);
  });

  it('transforms extents and geometries', () => {
    const extent = extentToLonLat([650000, 5700000, 660000, 5710000]);
    expect(extentFromLonLat(extent).map(Math.round)).toEqual([650000, 5700000, 660000, 5710000]);
    const line = { type: 'MultiLineString', coordinates: [[[650000, 5700000, 1200]], [[650100, 5700100]]] };
    const back = geometryFromLonLat(geometryToLonLat(line));
    expect(back.type).toBe('MultiLineString');
    expect((back.coordinates as number[][][])[0][0].map(Math.round)).toEqual([650000, 5700000, 1200]);
    const collection = { type: 'GeometryCollection', geometries: [{ type: 'Point', coordinates: [0, 0] }] };
    expect(geometryToLonLat(collection).geometries[0].coordinates).toEqual([0, 0]);
  });
});

describe('simplify', () => {
  it('keeps the points away from the line, in 2D', () => {
    const points = [
      [0, 0, 100],
      [1, 0.1, 100],
      [2, 5, 100],
      [3, 0.2, 100],
      [4, 0, 100],
    ];
    expect(simplify(points, 1)).toEqual([
      [0, 0],
      [2, 5],
      [4, 0],
    ]);
    expect(simplify(points, 10)).toEqual([
      [0, 0],
      [4, 0],
    ]);
    expect(simplify(points.slice(0, 2), 10)).toEqual([
      [0, 0],
      [1, 0.1],
    ]);
  });
});

describe('encodePolyline', () => {
  it('encodes latitude first, at 1e5', () => {
    // the example of the Google documentation
    expect(
      encodePolyline([
        [-120.2, 38.5],
        [-120.95, 40.7],
        [-126.453, 43.252],
      ])
    ).toBe('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
    expect(decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@')).toEqual([
      [-120.2, 38.5],
      [-120.95, 40.7],
      [-126.453, 43.252],
    ]);
  });
});
