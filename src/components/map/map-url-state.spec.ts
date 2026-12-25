import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { baseLayers, mapSlopeLayers } from './map-layers';
import {
  parseMapUrl,
  storedLayerCategory,
  storedMapDisplay,
  storedMapSettings,
  storeMapDisplay,
  storeMapSettings,
  withMapUrl,
  type MapUrlState,
} from './map-url-state';

const DEFAULT = baseLayers[0].title;
const state = (change: Partial<MapUrlState> = {}): MapUrlState => ({
  base: DEFAULT,
  slopes: [],
  overlays: [],
  protection: false,
  pin: '',
  ...change,
});

describe('the overlays of points in the URL', () => {
  it('reads them from the key of the overlays, apart from the tracks, and ignores the unknown ones', () => {
    expect(parseMapUrl({ overlays: 'route,nivoses,unknown,ffvl' })).toEqual({
      overlays: ['route'],
      points: ['nivoses', 'ffvl'],
    });
  });

  it('has the bulletins and the ski routes among them', () => {
    expect(parseMapUrl({ overlays: 'bulletins,winter-routes' }).points).toEqual(['bulletins', 'winter-routes']);
  });

  it('has the airspaces among them', () => {
    expect(parseMapUrl({ overlays: 'outing,airspaces' })).toEqual({ overlays: ['outing'], points: ['airspaces'] });
  });

  it('writes them after the tracks, none when nothing is shown', () => {
    expect(withMapUrl({}, state({ overlays: ['outing'], points: ['data-avalanche', 'romma'] }), DEFAULT)).toEqual({
      overlays: 'outing,data-avalanche,romma',
    });
    expect(withMapUrl({ overlays: 'nivoses' }, state({ points: [] }), DEFAULT)).toEqual({});
  });
});

describe('the tracks of the partner outings in the URL', () => {
  it('are a token of the key of the overlays, with the outings overlay', () => {
    expect(parseMapUrl({ overlays: 'outing,partners,nivoses' })).toEqual({
      overlays: ['outing'],
      partnerTracks: true,
      points: ['nivoses'],
    });
    expect(parseMapUrl({ overlays: 'outing' })).toEqual({ overlays: ['outing'], points: [] });
    expect(parseMapUrl({ bbox: '1,2,3,4' })).toEqual({});

    expect(withMapUrl({}, state({ overlays: ['outing'], partnerTracks: true, points: ['romma'] }), DEFAULT)).toEqual({
      overlays: 'outing,partners,romma',
    });
    expect(withMapUrl({}, state({ overlays: ['outing'], partnerTracks: false }), DEFAULT)).toEqual({
      overlays: 'outing',
    });
  });

  it('are not written without the outings overlay, and never as a key of their own', () => {
    expect(withMapUrl({}, state({ overlays: ['route'], partnerTracks: true }), DEFAULT)).toEqual({
      overlays: 'route',
    });
    expect(withMapUrl({ partners: '1' }, state(), DEFAULT)).toEqual({ partners: '1' });
  });
});

describe('parseMapUrl', () => {
  it('reads nothing from a query without map settings', () => {
    expect(parseMapUrl({ bbox: '1,2,3,4' })).toEqual({});
  });

  it('reads the "Waypoints" overlay apart from the other ones, and writes it back only when given', () => {
    expect(parseMapUrl({ waypoints: '1' })).toEqual({ waypoints: true });
    expect(parseMapUrl({ waypoints: '0', overlays: 'outing' })).toEqual({
      waypoints: false,
      overlays: ['outing'],
      points: [],
    });
    expect(parseMapUrl({ waypoints: 'yes' })).toEqual({});
    expect(withMapUrl({}, state({ waypoints: false }), DEFAULT)).toEqual({ waypoints: '0' });
    expect(withMapUrl({}, state({ waypoints: true }), DEFAULT)).toEqual({ waypoints: '1' });
    expect(withMapUrl({ waypoints: '1' }, state(), DEFAULT)).toEqual({});
  });

  it('reads the layers, the overlays, the protection areas and the pinned side', () => {
    expect(
      parseMapUrl({ layer: 'swiss', slopes: 'ign,swiss', overlays: 'route,outing', protection: '1', pin: 'right' })
    ).toEqual({
      base: 'SwissTopo',
      // one slope layer at a time: the last one of the link
      slopes: ['SwissTopo Slopes'],
      overlays: ['outing', 'route'],
      points: [],
      protection: true,
      pin: 'right',
    });
  });

  it('reads the hidden protection areas of the links written when they were shown by default', () => {
    expect(parseMapUrl({ protection: '0' })).toEqual({ protection: false });
  });

  it('ignores what it does not know', () => {
    expect(
      parseMapUrl({ layer: 'nope', slopes: 'nope,ign', overlays: 'nope', protection: 'yes', pin: 'left' })
    ).toEqual({
      slopes: ['IGN Slopes'],
      overlays: [],
      points: [],
    });
  });

  it('takes the first of a repeated parameter', () => {
    expect(parseMapUrl({ layer: ['ign', 'swiss'], pin: ['top', 'right'] })).toEqual({ base: 'IGN maps', pin: 'top' });
    expect(parseMapUrl({ pin: 'window' })).toEqual({ pin: 'window' });
  });
});

describe('withMapUrl', () => {
  it('writes only what differs from the default', () => {
    expect(withMapUrl({}, state(), DEFAULT)).toEqual({});
    expect(
      withMapUrl(
        {},
        state({
          base: 'SwissTopo',
          slopes: ['IGN Slopes'],
          overlays: ['outing', 'route'],
          protection: true,
          pin: 'top',
        }),
        DEFAULT
      )
    ).toEqual({ layer: 'swiss', slopes: 'ign', overlays: 'outing,route', protection: '1', pin: 'top' });
  });

  it('writes the protection areas when they differ from the default of the page', () => {
    expect(withMapUrl({}, state({ protection: true }), DEFAULT, true)).toEqual({});
    expect(withMapUrl({}, state({ protection: false }), DEFAULT, true)).toEqual({ protection: '0' });
  });

  it('keeps the other parameters and removes the settings that are back to the default', () => {
    expect(withMapUrl({ bbox: '1,2,3,4', overlays: 'outing', layer: 'ign' }, state(), DEFAULT)).toEqual({
      bbox: '1,2,3,4',
    });
  });

  it('gives an id to every layer, and one that comes back', () => {
    for (const layer of baseLayers) {
      const { layer: id } = withMapUrl({}, state({ base: layer.title }), '');
      expect(parseMapUrl({ layer: id as string }).base).toBe(layer.title);
    }
    for (const layer of mapSlopeLayers) {
      const { slopes } = withMapUrl({}, state({ slopes: [layer.title] }), DEFAULT);
      expect(parseMapUrl({ slopes: slopes as string }).slopes).toEqual([layer.title]);
    }
  });
});

describe('the CampTopo map and its setting', () => {
  afterEach(() => window.localStorage.clear());

  it('are one id of the layer, without a key of their own', () => {
    for (const [campTopo, layer] of [
      ['base', 'camptopo'],
      ['ski', 'camptopo-ski'],
      ['hike', 'camptopo-hike'],
      ['mtb', 'camptopo-mtb'],
    ] as const) {
      expect(withMapUrl({}, state({ base: 'CampTopo', campTopo }), DEFAULT)).toEqual({ layer });
      expect(parseMapUrl({ layer })).toEqual({ base: 'CampTopo', campTopo });
    }
    expect(parseMapUrl({ layer: 'camptopo-run' })).toEqual({});
    // the setting of a map which is not shown is not written
    expect(withMapUrl({}, state({ campTopo: 'ski' }), DEFAULT)).toEqual({});
  });

  it('are stored as the category and the setting next to it', () => {
    storeMapSettings({ category: 'camptopo' }, DEFAULT);
    storeMapSettings({ campTopo: 'ski' }, DEFAULT);

    expect(storedLayerCategory()).toBe('camptopo');
    expect(storedMapSettings()).toEqual({ campTopo: 'ski' });

    storeMapSettings({ campTopo: 'base' }, DEFAULT);
    expect(JSON.parse(window.localStorage.getItem('DocumentMap.preferences')!).settings).toEqual({
      category: 'camptopo',
    });
  });

  it('are kept as the layer by the maps which remember what they show', () => {
    storeMapDisplay({ base: 'CampTopo', campTopo: 'mtb' }, 'own-');
    expect(storedMapDisplay('own-')).toEqual({ base: 'CampTopo', campTopo: 'mtb' });
    // the setting stays when the layer is stored alone
    storeMapDisplay({ base: 'CampTopo' }, 'own-');
    expect(storedMapDisplay('own-')).toEqual({ base: 'CampTopo', campTopo: 'mtb' });
  });
});

describe('settings stored on this device', () => {
  afterEach(() => window.localStorage.removeItem('DocumentMap.preferences'));

  it('stores what differs from the default, with the ids of the URL, but no overlays nor pinned side', () => {
    storeMapSettings({ category: 'national', slopes: ['IGN Slopes'] }, DEFAULT);
    storeMapSettings({ protection: true }, DEFAULT);

    expect(JSON.parse(window.localStorage.getItem('DocumentMap.preferences')!)).toEqual({
      settings: { category: 'national', slopes: 'ign', protection: '1' },
    });
    expect(storedMapSettings()).toEqual({ slopes: ['IGN Slopes'], protection: true });
    expect(storedLayerCategory()).toBe('national');

    // the category of the default layer is the default
    storeMapSettings({ category: 'topo' }, DEFAULT);
    expect(JSON.parse(window.localStorage.getItem('DocumentMap.preferences')!).settings.category).toBeUndefined();
    expect(storedLayerCategory()).toBeUndefined();
  });

  it('reads the category of the layer stored before the categories, and stores it as a category', () => {
    window.localStorage.setItem('DocumentMap.preferences', JSON.stringify({ settings: { layer: 'swiss-ortho' } }));
    expect(storedLayerCategory()).toBe('ortho');
    // the layer itself is not a stored setting any more
    expect(storedMapSettings()).toEqual({});

    storeMapSettings({ slopes: ['IGN Slopes'] }, DEFAULT);
    expect(JSON.parse(window.localStorage.getItem('DocumentMap.preferences')!)).toEqual({
      settings: { category: 'ortho', slopes: 'ign' },
    });
  });

  it('does not store the pinned side, and drops the one a device stored before at the next change', () => {
    window.localStorage.setItem('DocumentMap.preferences', JSON.stringify({ settings: { slopes: 'ign', pin: 'top' } }));
    expect(storedMapSettings()).toEqual({ slopes: ['IGN Slopes'] });

    storeMapSettings({ protection: true }, DEFAULT);
    expect(JSON.parse(window.localStorage.getItem('DocumentMap.preferences')!)).toEqual({
      settings: { slopes: 'ign', protection: '1' },
    });
  });

  it('ignores an unknown category', () => {
    window.localStorage.setItem('DocumentMap.preferences', JSON.stringify({ settings: { category: 'relief' } }));
    expect(storedLayerCategory()).toBeUndefined();
    window.localStorage.setItem('DocumentMap.preferences', JSON.stringify({ settings: { category: ['ortho'] } }));
    expect(storedLayerCategory()).toBe('ortho');
    window.localStorage.setItem('DocumentMap.preferences', JSON.stringify({ settings: { category: 42 } }));
    expect(storedLayerCategory()).toBeUndefined();
  });

  it('ignores the overlays a device stored before, and drops them at the next change', () => {
    window.localStorage.setItem('DocumentMap.preferences', JSON.stringify({ settings: { overlays: 'outing,route' } }));
    expect(storedMapSettings()).toEqual({});

    storeMapSettings({ protection: true }, DEFAULT);
    expect(JSON.parse(window.localStorage.getItem('DocumentMap.preferences')!)).toEqual({
      settings: { protection: '1' },
    });
  });

  it('keeps the protection areas hidden or shown, as the user chose: the pages have different defaults', () => {
    storeMapSettings({ protection: false }, DEFAULT);
    storeMapSettings({ category: 'national' }, DEFAULT);
    expect(JSON.parse(window.localStorage.getItem('DocumentMap.preferences')!)).toEqual({
      settings: { category: 'national', protection: '0' },
    });
    expect(storedMapSettings()).toEqual({ protection: false });
  });

  it('reads nothing when nothing, or something unknown, is stored', () => {
    expect(storedMapSettings()).toEqual({});
    window.localStorage.setItem('DocumentMap.preferences', JSON.stringify({ settings: { layer: 'nope', pin: 'top' } }));
    expect(storedMapSettings()).toEqual({});
  });

  it('ignores the values that are not strings, and keeps the others', () => {
    window.localStorage.setItem(
      'DocumentMap.preferences',
      JSON.stringify({ settings: { layer: 'ign', slopes: 42, overlays: { a: 1 }, protection: false } })
    );
    expect(storedMapSettings()).toEqual({ slopes: [] });
    expect(storedLayerCategory()).toBe('national');
    window.localStorage.setItem('DocumentMap.preferences', JSON.stringify({ settings: 42 }));
    expect(storedMapSettings()).toEqual({});
  });
});

describe('the rest of what a map shows, kept on this device', () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => window.localStorage.clear());

  it('keeps each change with the others, under the key of the map only', () => {
    storeMapDisplay({ base: 'IGN maps' }, 'own-');
    storeMapDisplay({ overlays: ['outing'] }, 'own-');
    storeMapDisplay({ partnerTracks: true }, 'own-');
    storeMapDisplay({ slopesOpacity: { 'IGN Slopes': 0.4 }, protectionOpacity: 0.5 }, 'own-');
    storeMapDisplay({ grey: true, greyWithSlopes: false }, 'own-');
    expect(storedMapDisplay('own-')).toEqual({
      base: 'IGN maps',
      overlays: ['outing'],
      partnerTracks: true,
      slopesOpacity: { 'IGN Slopes': 0.4 },
      protectionOpacity: 0.5,
      grey: true,
      greyWithSlopes: false,
    });
    expect(storedMapDisplay('')).toEqual({});
    // one slider: the others stay
    storeMapDisplay({ slopesOpacity: { 'Expert slopes': 0.2 } }, 'own-');
    expect(storedMapDisplay('own-').slopesOpacity).toEqual({ 'IGN Slopes': 0.4, 'Expert slopes': 0.2 });
    storeMapDisplay({ overlays: [] }, 'own-');
    expect(storedMapDisplay('own-').overlays).toEqual([]);
  });

  it('ignores what is not valid', () => {
    const store = (display: unknown) =>
      window.localStorage.setItem('DocumentMap.preferences', JSON.stringify({ 'own-display': display }));
    store({ layer: 'nope', slopesOpacity: { ign: 3, nope: 1 }, protectionOpacity: 'a', grey: 1 });
    expect(storedMapDisplay('own-')).toEqual({ slopesOpacity: {} });
    store(42);
    expect(storedMapDisplay('own-')).toEqual({});
  });
});
