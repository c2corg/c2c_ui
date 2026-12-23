// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { winterRouteKey, winterRouteTitle } from './winter-route';

import type { WinterRoute } from '@/components/yeti/yetix-types';

const $gettext = (text: string, params: Record<string, string> = {}) =>
  text.replace(/%\{(\w+)\}/g, (_, name) => params[name]);
const route = (properties: Record<string, unknown>) =>
  ({ type: 'Feature', geometry: { type: 'LineString', coordinates: [[6, 45]] }, properties }) as WinterRoute;

describe('winterRouteTitle', () => {
  it('is where it goes from and to, else its name in the language of the page, else its name', () => {
    expect(winterRouteTitle(route({ start: 'A', stop: 'B', name: 'N' }), $gettext, 'fr')).toBe('From A to B');
    expect(winterRouteTitle(route({ start: 'A', name: 'N', name_fr: 'Nf' }), $gettext, 'fr')).toBe('Nf');
    expect(winterRouteTitle(route({ name: 'N', name_fr: 'Nf' }), $gettext, 'de')).toBe('N');
    expect(winterRouteTitle(route({}), $gettext, 'fr')).toBe('Winter hiking routes');
  });
});

describe('winterRouteKey', () => {
  it('is the id of the route, else its line', () => {
    expect(winterRouteKey(route({ id: 0 }))).toBe('0');
    expect(winterRouteKey(route({}))).toContain('[[6,45]]');
  });
});
