import { describe, expect, it } from 'vitest';

import {
  densityLayers,
  documentOverlayFilters,
  heatmapWeight,
  isPartnerTrack,
  type OverlayTrack,
  type PartnerTrack,
  overlayTrackId,
  overlayTracksOf,
  partnerCredit,
  searchOverlayFilters,
  snapExtent,
  sortTracks,
  trackHighlightLayers,
} from './density-overlays';

import { densityTracks } from '@/js/apis/c2c/schemas';
import { OTHER_SOURCE_COLOR } from '@/js/partner-sources';

describe('snapExtent', () => {
  it('contains the view, and is at most one and a half times as wide', () => {
    for (const view of [
      [635123, 5723456, 641890, 5728001],
      [-1234.5, -987.25, 4321.75, 3456.5],
      [100000, 6000000, 100020, 6000013],
    ]) {
      const box = snapExtent(view);
      expect(box[0]).toBeLessThanOrEqual(view[0]);
      expect(box[1]).toBeLessThanOrEqual(view[1]);
      expect(box[2]).toBeGreaterThanOrEqual(view[2]);
      expect(box[3]).toBeGreaterThanOrEqual(view[3]);
      expect(box[2] - box[0]).toBeLessThanOrEqual(1.5 * (view[2] - view[0]) + 1e-6);
    }
  });

  it('gives the same box for views that are a little apart', () => {
    const view = [635000, 5723000, 641000, 5727000];
    const moved = [635010, 5723010, 641010, 5727010];

    expect(snapExtent(moved)).toEqual(snapExtent(view));
  });

  it('gives another box for a view that moved a lot, or zoomed', () => {
    const view = [635000, 5723000, 641000, 5727000];

    expect(snapExtent([665000, 5723000, 671000, 5727000])).not.toEqual(snapExtent(view));
    expect(snapExtent([636000, 5724000, 640000, 5726000])).not.toEqual(snapExtent(view));
  });

  it('leaves a box with no width as it is', () => {
    expect(snapExtent([1, 2, 1, 2])).toEqual([1, 2, 1, 2]);
  });
});

describe('documentOverlayFilters', () => {
  it('shows the outings of a route, and the routes of its activities', () => {
    expect(documentOverlayFilters({ type: 'r', document_id: 4, activities: ['skitouring', 'snowshoeing'] })).toEqual({
      outing: { r: 4 },
      route: { act: 'skitouring,snowshoeing' },
    });
  });

  it('shows all the routes around a route without activities', () => {
    expect(documentOverlayFilters({ type: 'r', document_id: 4 })).toEqual({ outing: { r: 4 }, route: null });
    expect(documentOverlayFilters({ type: 'r', document_id: 4, activities: [] }).route).toBeNull();
  });

  it('shows what is linked to a waypoint or an area', () => {
    expect(documentOverlayFilters({ type: 'w', document_id: 5 })).toEqual({ outing: { w: 5 }, route: { w: 5 } });
    expect(documentOverlayFilters({ type: 'a', document_id: 6 })).toEqual({ outing: { a: 6 }, route: { a: 6 } });
  });

  it('shows the outings of a profile', () => {
    expect(documentOverlayFilters({ type: 'u', document_id: 7 })).toEqual({ outing: { u: 7 }, route: null });
  });

  it('shows the routes of an outing, and the outings of any of them', () => {
    const outing = { type: 'o', document_id: 8, associations: { routes: [{ document_id: 1 }, { document_id: 2 }] } };

    expect(documentOverlayFilters(outing)).toEqual({ outing: { r: '1,2' }, route: { ids: '1,2' } });
  });

  it('shows nothing for an outing without routes', () => {
    // `ids` with an empty list matches nothing, whereas `r` with one would match every outing
    expect(documentOverlayFilters({ type: 'o', document_id: 8 })).toEqual({ outing: { ids: '' }, route: { ids: '' } });
  });

  it('does not filter the other documents', () => {
    expect(documentOverlayFilters({ type: 'b', document_id: 9 })).toEqual({ outing: null, route: null });
    expect(documentOverlayFilters({ type: 'r' })).toEqual({ outing: null, route: null });
  });
});

describe('searchOverlayFilters', () => {
  const query = { act: 'hiking', date: '2016-01-01', offset: '30', sort: 'id', bbox: '1,2,3,4', pl: 'fr' };

  it('does not filter anything for a search without filters, nor for its pagination or its sort', () => {
    // the whole listing of outings, or of routes: the overlays only get the box of the map
    expect(searchOverlayFilters('outing', {})).toEqual({ outing: {}, route: null });
    expect(searchOverlayFilters('route', {})).toEqual({ outing: null, route: {} });
    expect(searchOverlayFilters('route', { offset: '30', limit: '30', sort: 'id' })).toEqual({
      outing: null,
      route: {},
    });
  });

  it('does not take the settings of the map in the URL for filters', () => {
    expect(
      searchOverlayFilters('outing', {
        act: 'hiking',
        layer: 'ign',
        slopes: 'swiss',
        overlays: 'outing,route',
        pin: 'top',
      })
    ).toEqual({ outing: { act: 'hiking' }, route: { act: 'hiking' } });
    expect(searchOverlayFilters('route', { overlays: 'outing', view: 'map' })).toEqual({ outing: null, route: {} });
  });

  it('does not take the activities of the overlays of /map for a filter either', () => {
    expect(searchOverlayFilters('route', { oact: 'hiking', act: 'skitouring' })).toEqual({
      outing: { act: 'skitouring' },
      route: { act: 'skitouring' },
    });
  });

  it('applies the search filters to the overlay of the searched type', () => {
    expect(searchOverlayFilters('outing', query)).toEqual({
      outing: { act: 'hiking', date: '2016-01-01' },
      route: { act: 'hiking' },
    });
    expect(searchOverlayFilters('route', query)).toEqual({
      outing: { act: 'hiking' },
      route: { act: 'hiking', date: '2016-01-01' },
    });
  });

  it('gives nothing to the other overlay without activities', () => {
    expect(searchOverlayFilters('outing', { date: '2016-01-01' })).toEqual({
      outing: { date: '2016-01-01' },
      route: null,
    });
  });

  it('ignores the filters given more than once', () => {
    expect(searchOverlayFilters('route', { act: ['hiking', 'skitouring'] })).toEqual({ outing: null, route: {} });
  });

  it('gives the other overlay the filters that mean the same for both: areas, waypoints, users, ratings', () => {
    const search = { act: 'skitouring', a: '14384', w: '37268', u: '5', trat: '2.1,3.3', grat: 'AD', q: 'Telliers' };

    expect(searchOverlayFilters('route', search).outing).toEqual({
      act: 'skitouring',
      a: '14384',
      w: '37268',
      u: '5',
      trat: '2.1,3.3',
      grat: 'AD',
    });
    expect(searchOverlayFilters('outing', search).route).toEqual({
      act: 'skitouring',
      a: '14384',
      w: '37268',
      u: '5',
      trat: '2.1,3.3',
      grat: 'AD',
    });
  });

  it('does not give the other overlay what is about the documents searched: title, dates, quality', () => {
    expect(
      searchOverlayFilters('outing', { q: 'Telliers', date: '2024-01-01', qa: 'great', ofreq: 'quiet' }).route
    ).toBeNull();
    expect(searchOverlayFilters('route', { q: 'Telliers', qa: 'great', walt: '2000,3000' }).outing).toBeNull();
  });

  it('shows the routes of the outings searched on given routes', () => {
    expect(searchOverlayFilters('outing', { r: '4,5', act: 'hiking' })).toEqual({
      outing: { r: '4,5', act: 'hiking' },
      route: { act: 'hiking', ids: '4,5' },
    });
    expect(searchOverlayFilters('outing', { r: '4' }).route).toEqual({ ids: '4' });
  });

  it('does not filter the overlays of the other document types', () => {
    expect(searchOverlayFilters('waypoint', query)).toEqual({ outing: null, route: null });
  });
});

describe('sortTracks', () => {
  const outing = (document_id: number, date_end: string) => ({
    document_id,
    type: 'o',
    title: `Outing ${document_id}`,
    date_end,
  });
  const route = (document_id: number, title: string) => ({ document_id, type: 'r', title });

  it('puts the most recent outings first', () => {
    const tracks = [outing(1, '2024-02-18'), outing(2, '2024-12-15'), outing(3, '2017-12-23')];

    expect(sortTracks(tracks).map((track) => track.document_id)).toEqual([2, 1, 3]);
  });

  it('puts the latest created first among the outings of a day', () => {
    const tracks = [outing(1, '2024-12-15'), outing(5, '2024-12-15'), outing(3, '2024-12-15')];

    expect(sortTracks(tracks).map((track) => track.document_id)).toEqual([5, 3, 1]);
  });

  it('lists the routes, by title, before the outings, which are more numerous', () => {
    const tracks = [route(10, 'Normale'), outing(1, '2024-02-18'), route(11, 'Arête'), outing(2, '2024-12-15')];

    expect(sortTracks(tracks).map((track) => track.document_id)).toEqual([11, 10, 2, 1]);
  });

  it('does not change the list it is given', () => {
    const tracks = [outing(1, '2020-01-01'), outing(2, '2024-01-01')];
    sortTracks(tracks);

    expect(tracks.map((track) => track.document_id)).toEqual([1, 2]);
  });
});

describe('heatmapWeight', () => {
  it('goes from 0 to 1', () => {
    expect(heatmapWeight(0, 100)).toBe(0);
    expect(heatmapWeight(100, 100)).toBe(1);
    expect(heatmapWeight(1, 1)).toBe(1);
  });

  it('keeps a place with one outing visible next to a place with tens of thousands', () => {
    // the weight is the opacity: a few percent would be transparent
    expect(heatmapWeight(1, 100000)).toBeGreaterThanOrEqual(0.4);
    expect(heatmapWeight(1, 100000)).toBeLessThan(heatmapWeight(10, 100000));
  });

  it('does not leave the places with few documents in the dark next to the busiest one', () => {
    // a tenth of the documents of the busiest place: far more than a tenth of its weight
    expect(heatmapWeight(10, 100)).toBeGreaterThan(0.4);
    expect(heatmapWeight(2, 100)).toBeGreaterThan(heatmapWeight(1, 100));
  });

  it('copes with an empty map', () => {
    expect(heatmapWeight(0, 0)).toBe(0);
  });
});

describe('the tracks of the partner outings', () => {
  const geometry = { geom_detail: '{"type":"LineString","coordinates":[[0,0],[1,1]]}' };
  const hike = { document_id: 7, type: 'o', title: 'Hike', date_end: '2024-01-02', geometry };
  const partner = {
    id: 'gulliver:42',
    source: 'gulliver',
    type: 'o',
    title: 'Gita',
    url: 'https://www.gulliver.it/itinerari/x/42/',
    date_end: '2024-01-03',
    geometry,
  };

  it('are accepted by the answer of the API, next to those of c2c', () => {
    const answer = { documents: [hike, partner], truncated: false };

    expect(densityTracks.safeParse(answer).success).toBe(true);
    expect(densityTracks.safeParse({ documents: [{ ...partner, id: 5 }], truncated: false }).success).toBe(false);
  });

  it('are credited to their author and their site, as far as the author is known', () => {
    expect(partnerCredit({ ...partner, author: 'Bob' } as PartnerTrack)).toBe('© Bob / gulliver');
    expect(partnerCredit({ ...partner, author: undefined } as PartnerTrack)).toBe('© gulliver');
  });

  it('are told from the documents of c2c, and what cannot be drawn is dropped', () => {
    expect(isPartnerTrack(partner)).toBe(true);
    expect(isPartnerTrack(hike)).toBe(false);
    const unknown = { type: 'o', geometry };

    expect(overlayTracksOf([hike, partner, unknown])).toEqual([hike, partner]);
    expect([hike, partner].map((track) => overlayTrackId(track as never))).toEqual([7, 'gulliver:42']);
  });

  it('are listed with the outings of c2c, the most recent first, without a document id', () => {
    const older = { ...partner, id: 'skitour:1', source: 'skitour', date_end: '2024-01-02' };

    expect(sortTracks<OverlayTrack>([hike, older, partner]).map((track) => track.document_id ?? track.id)).toEqual([
      'gulliver:42',
      7,
      'skitour:1',
    ]);
  });

  it('are drawn in the color of their source, on a white casing, only for the outings', () => {
    const paint = (layers: { id: string; paint?: unknown }[], id: string) =>
      (layers.find((layer) => layer.id === id)!.paint as Record<string, unknown>)['line-color'];
    const outing = densityLayers('outing');

    const line = paint(outing, 'tracks-outing-line') as unknown[];
    // a feature with a source: a color per source, the grey of the list for the others; without one (c2c): the orange
    expect(line[0]).toBe('case');
    expect(line[1]).toEqual(['has', 'source']);
    const bySource = line[2] as unknown[];
    expect(bySource[0]).toBe('match');
    expect(bySource).toContain('skitour');
    expect(bySource).toContain('#1c5a8c');
    expect(bySource).not.toContain('c2c');
    expect(bySource.at(-1)).toBe(OTHER_SOURCE_COLOR);
    expect(line.at(-1)).toBe('#ff9933');
    expect(paint(outing, 'tracks-outing-casing')).toEqual(['case', ['has', 'source'], '#ffffff', '#2b2b2b']);
    // the highlight of a track too
    expect((paint(trackHighlightLayers(), 'track-highlight-line-outing') as unknown[])[0]).toBe('case');
    // the routes have no partner
    expect(paint(densityLayers('route'), 'tracks-route-line')).toBe('#337ab7');
  });
});
