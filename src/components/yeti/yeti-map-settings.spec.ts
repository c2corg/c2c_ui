import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { migrateStoredLayers, YETI_SETTINGS_KEY } from './yeti-map-settings';

import { storedLayerCategory, storedMapDisplay, storedMapSettings } from '@/components/map/map-url-state';
import { getPreferences } from '@/js/vue-plugins/local-storage';

beforeEach(() => window.localStorage.clear());
afterEach(() => window.localStorage.clear());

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
  it('keeps the layer itself, also where only its category was read, unless another one was chosen since', () => {
    yeti().set('yeti-map-layers-base', 'IGN maps');
    const own = getPreferences('DocumentMap');
    own.set('yeti-map-settings', { category: 'ortho' });
    migrateStoredLayers();
    expect(storedMapDisplay(YETI_SETTINGS_KEY)).toEqual({});

    own.set('yeti-map-settings', { category: 'national' });
    migrateStoredLayers();
    expect(storedMapDisplay(YETI_SETTINGS_KEY)).toEqual({ base: 'IGN maps' });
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
