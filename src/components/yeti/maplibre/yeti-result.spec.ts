import { describe, expect, it } from 'vitest';

import { imageCoordinates, parseYetiResult } from './yeti-result';

// what the YETI service answers: the image, its extent in degrees, the legend
export const wpsAnswer = (bbox = '6.1,45.0,6.3,45.2') => `<?xml version="1.0"?>
<wps:ExecuteResponse xmlns:wps="http://www.opengis.net/wps/1.0.0">
  <wps:ProcessOutputs>
    <wps:Output><wps:Data><wps:ComplexData>AAAA</wps:ComplexData></wps:Data></wps:Output>
    <wps:Output><wps:Data><wps:ComplexData>${bbox}</wps:ComplexData></wps:Data></wps:Output>
    <wps:Output><wps:Data><wps:ComplexData>${JSON.stringify({
      items: [{ color: [255, 0, 10], text: { en: 'Risky slopes' } }],
      attributions: ['IGN'],
      comment: { en: 'Consider the slopes' },
    })}</wps:ComplexData></wps:Data></wps:Output>
  </wps:ProcessOutputs>
</wps:ExecuteResponse>`;

describe('parseYetiResult', () => {
  it('reads the image, its extent and its legend', () => {
    const result = parseYetiResult(wpsAnswer());
    expect(result.image).toBe('data:image/png;base64,AAAA');
    expect(result.bbox).toEqual([6.1, 45.0, 6.3, 45.2]);
    expect(result.legend.items[0].color).toBe('rgb(255, 0, 10)');
    expect(result.attributions).toEqual(['IGN']);
  });
  it('reads the first four numbers of the extent, whatever surrounds or follows them', () => {
    expect(parseYetiResult(wpsAnswer('\n 6.1, 45.0 ,6.3,45.2,\n')).bbox).toEqual([6.1, 45.0, 6.3, 45.2]);
    expect(parseYetiResult(wpsAnswer('6.1,45.0,6.3,45.2,6.1,45.0')).bbox).toEqual([6.1, 45.0, 6.3, 45.2]);
  });
  it('says what the service answered when it is not an extent', () => {
    expect(() => parseYetiResult(wpsAnswer('[6.1,45.0,6.3,45.2]'))).toThrow(
      'No extent in the answer: "[6.1,45.0,6.3,45.2]"'
    );
  });
  it('refuses an answer that is not one of the service', () => {
    expect(() => parseYetiResult('<error/>')).toThrow('Unexpected answer');
    expect(() => parseYetiResult(wpsAnswer('1,2,3'))).toThrow('No extent');
  });
});

describe('imageCoordinates', () => {
  it('lists the corners from the north west, clockwise', () => {
    expect(imageCoordinates([1, 2, 3, 4])).toEqual([
      [1, 4],
      [3, 4],
      [3, 2],
      [1, 2],
    ]);
  });
});
