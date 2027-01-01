import { expression, latest } from '@maplibre/maplibre-gl-style-spec';
import { describe, expect, it } from 'vitest';

import { transportColourExpression, transportDashExpression, transportLineColour } from './transport';

const evaluate = (value: unknown, property: 'line-color' | 'line-dasharray', properties: object) => {
  const compiled = expression.createExpression(value, latest.paint_line[property] as never);
  if (compiled.result === 'error') throw new Error(compiled.value.map(({ message }) => message).join());
  return compiled.value.evaluate({ zoom: 12 }, { type: 2, properties } as never);
};
const hex = ({ r, g, b }: { r: number; g: number; b: number }) =>
  '#' +
  [r, g, b]
    .map((part) =>
      Math.round(part * 255)
        .toString(16)
        .padStart(2, '0')
    )
    .join('');

describe('the drawing of the public transport lines', () => {
  it.each([
    [{ mode: 'bus', colour: '#AFCA0B' }, '#afca0b'],
    [{ mode: 'bus', colour: 'red' }, '#ff0000'],
    [{ mode: 'train', colour: 'rouge vif' }, '#4a5568'],
    [{ mode: 'ferry' }, '#1f9bd1'],
    [{}, '#1f6fd1'],
  ])('gives %o the same colour on the map and on its card', (properties, colour) => {
    expect(transportLineColour(properties)).toBe(colour);
    expect(hex(evaluate(transportColourExpression, 'line-color', properties))).toBe(colour);
  });

  it('dashes the lines that are not on a road', () => {
    expect(evaluate(transportDashExpression, 'line-dasharray', { mode: 'train' })).toEqual([3.5, 1.5]);
    expect(evaluate(transportDashExpression, 'line-dasharray', { mode: 'bus' })).toEqual([1, 0]);
  });
});
