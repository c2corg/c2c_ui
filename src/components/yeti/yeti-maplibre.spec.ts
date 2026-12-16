import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { migrateStoredLayers, YETI_SETTINGS_KEY, yetiMaplibreEnabled } from './yeti-maplibre';

import { storedLayerCategory, storedMapSettings } from '@/components/map/map-url-state';
import { getPreferences } from '@/js/vue-plugins/local-storage';

beforeEach(() => window.localStorage.clear());
afterEach(() => window.localStorage.clear());

describe('yetiMaplibreEnabled', () => {
  it('is off until it is asked for', () => {
    expect(yetiMaplibreEnabled({})).toBe(false);
  });
  it('is turned on by the link, and stays on for this device', () => {
    expect(yetiMaplibreEnabled({ 'yeti-maplibre': '1' })).toBe(true);
    expect(yetiMaplibreEnabled({})).toBe(true);
  });
  it('is turned off by the link', () => {
    yetiMaplibreEnabled({ 'yeti-maplibre': '1' });
    expect(yetiMaplibreEnabled({ 'yeti-maplibre': ['0'] })).toBe(false);
    expect(yetiMaplibreEnabled({})).toBe(false);
  });
  it('ignores anything else', () => {
    yetiMaplibreEnabled({ 'yeti-maplibre': '1' });
    expect(yetiMaplibreEnabled({ 'yeti-maplibre': 'yes' })).toBe(true);
  });
});

describe('migrateStoredLayers', () => {
  const yeti = () => getPreferences('Yeti');

  it('does nothing when the OpenLayers map stored nothing', () => {
    migrateStoredLayers();
    expect(window.localStorage.getItem('DocumentMap.preferences')).toBeNull();
  });
  it('keeps the category of the base layer and the slopes of the OpenLayers map, under the names of the portal', () => {
    yeti().set('yeti-map-layers-base', 'ESRI World Imagery');
    yeti().set('yeti-map-layers-slopes', ['IGN Slopes', 'not a layer']);
    migrateStoredLayers();
    expect(storedLayerCategory(YETI_SETTINGS_KEY)).toBe('ortho');
    expect(storedMapSettings(YETI_SETTINGS_KEY)).toEqual({ slopes: ['IGN Slopes'] });
    // the document pages keep theirs
    expect(storedLayerCategory()).toBeUndefined();
    expect(storedMapSettings()).toEqual({});
  });
  it('leaves the old names for the OpenLayers map, and does not read them again once the portal has its own', () => {
    yeti().set('yeti-map-layers-base', 'ESRI World Imagery');
    migrateStoredLayers();
    expect(yeti().get('yeti-map-layers-base')).toBe('ESRI World Imagery');

    yeti().set('yeti-map-layers-base', 'OpenTopoMap');
    migrateStoredLayers();
    expect(storedLayerCategory(YETI_SETTINGS_KEY)).toBe('ortho');
  });
});
