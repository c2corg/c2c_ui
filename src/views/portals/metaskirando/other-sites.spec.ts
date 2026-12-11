import { describe, expect, it } from 'vitest';

import { c2cOuting, linkedOuting, partnerRoute } from './fixtures';
import {
  apiLang,
  isBadRequest,
  otherSiteOutings,
  otherSitesDate,
  outingsQuery,
  PARTNER_SOURCES,
  roleOf,
  routesBySite,
  routesQuery,
} from './other-sites';

const NOW = new Date('2026-12-11T13:00:00Z');

describe('the queries', () => {
  it('asks the last 365 days, in UTC, which the API allows with a waypoint', () => {
    expect(otherSitesDate(NOW)).toBe('2025-12-11,2026-12-11');
  });

  it('asks the partner sources only for the outings, never c2c', () => {
    expect(PARTNER_SOURCES).toContain('skitour');
    expect(PARTNER_SOURCES).not.toContain('c2c');
    expect(outingsQuery(37371, 'fr', NOW)).toEqual({
      w: 37371,
      date: '2025-12-11,2026-12-11',
      sources: PARTNER_SOURCES,
      limit: 300,
      pl: 'fr',
    });
  });

  it('asks the partner routes of a waypoint (w), or of a route (r, those matching it), of nothing else', () => {
    expect(routesQuery({ type: 'w', document_id: 1 }, 'en', NOW)).toMatchObject({ w: 1, pl: 'en' });
    expect(routesQuery({ type: 'r', document_id: 2 }, 'en', NOW)).toMatchObject({ r: 2 });
    expect(routesQuery({ type: 'r', document_id: 2 }, 'en', NOW)).not.toHaveProperty('w');
    expect(routesQuery({ type: 'o', document_id: 3 })).toBeNull();
    expect(routesQuery({ type: 'w' })).toBeNull();
  });

  it('names the language as the API does, and none it does not have (it answers 400 to the UI names)', () => {
    expect(apiLang('fr')).toBe('fr');
    expect(apiLang('zh_CN')).toBe('zh');
    expect(apiLang('hu')).toBeUndefined();
    expect(apiLang(undefined)).toBeUndefined();
    expect(outingsQuery(1, 'hu', NOW).pl).toBeUndefined();
    expect(routesQuery({ type: 'w', document_id: 1 }, 'zh_CN', NOW)?.pl).toBe('zh');
  });

  it('knows a refusal of the API', () => {
    expect(isBadRequest({ response: { status: 400 } })).toBe(true);
    expect(isBadRequest({ response: { status: 404 } })).toBe(false);
    expect(isBadRequest(new Error('Network'))).toBe(false);
    expect(isBadRequest(undefined)).toBe(false);
  });
});

describe('otherSiteOutings', () => {
  it('keeps the partner outings in the order of the API, each once, and leaves out those of c2c', () => {
    const items = [
      linkedOuting({ id: 'skitour:1' }),
      c2cOuting(),
      linkedOuting({ id: 'gulliver:2', source: 'gulliver' }),
      linkedOuting({ id: 'skitour:1', title: 'Twice' }),
    ];
    expect(otherSiteOutings(items).map(({ id, title }) => [id, title])).toEqual([
      ['skitour:1', 'Grand Arc'],
      ['gulliver:2', 'Grand Arc'],
    ]);
  });
});

describe('roleOf', () => {
  it('is the best role of the waypoint, none when the outing does not pass by it or the role is unknown', () => {
    const outing = linkedOuting({
      waypoints: [
        { document_id: 1, role: 'end', position: 0 },
        { document_id: 1, role: 'start', position: 0 },
        { document_id: 2, role: 'summit', position: 0 },
        { document_id: 3, role: 'whatever', position: 0 },
      ],
    });
    expect(roleOf(outing, 1)).toBe('start');
    expect(roleOf(outing, 2)).toBe('summit');
    expect(roleOf(outing, 3)).toBeNull();
    expect(roleOf(outing, 4)).toBeNull();
    expect(roleOf(linkedOuting({ waypoints: undefined }), 1)).toBeNull();
  });
});

describe('routesBySite', () => {
  it('puts a partner route by the c2c route it matches, the others apart, nothing guessed', () => {
    const matching = partnerRoute();
    const twin = partnerRoute({ id: 'gulliver:7', source: 'gulliver' });
    const noMatch = partnerRoute({ id: 'skitour:12', match: null });
    const elsewhere = partnerRoute({
      id: 'skitour:13',
      match: { document_id: 99, title: null, score: 1, method: 'title' },
    });

    const { matched, others } = routesBySite([matching, twin, noMatch, elsewhere, partnerRoute()], [46393, 50000]);

    expect([...matched.keys()]).toEqual([46393]);
    expect(matched.get(46393)).toEqual([matching, twin]);
    expect(others).toEqual([noMatch, elsewhere]);
  });
});
