// Yeti on the shared map (C2cMap), behind a flag until it does all that the OpenLayers one does (#5648)
import type { InjectionKey } from 'vue';
import type { LocationQuery } from 'vue-router';

import { baseLayers, categoryOf, mapSlopeLayers } from '@/components/map/map-layers';
import { storeMapSettings } from '@/components/map/map-url-state';
import { getPreferences } from '@/js/vue-plugins/local-storage';

// The prefix of the names the shared map keeps its settings under (the settingsKey of C2cMap): next to the other
// 'yeti-map-*' ones of the portal, apart from those of the document pages
export const YETI_SETTINGS_KEY = 'yeti-map-';
export const YETI_LAYER_PANEL_ID = 'yeti-layer-panel';

const FLAG = 'yeti-maplibre';

// The map YetiView mounted, given to the panels under it (provide/inject), which differ between the two: the preference
// is read once, by the page. Read again by a panel, another tab could have changed it since. Absent: the OpenLayers map
export const YETI_MAPLIBRE_KEY: InjectionKey<boolean> = Symbol('yeti-maplibre');

// The shared map is on for this device when asked for: ?yeti-maplibre=1 turns it on, and it stays on; ?yeti-maplibre=0
// back to the OpenLayers one
export function yetiMaplibreEnabled(query: LocationQuery): boolean {
  const preferences = getPreferences('Yeti');
  // what another tab stored since this one read it
  preferences.reload();
  const asked = Array.isArray(query[FLAG]) ? query[FLAG][0] : query[FLAG];
  if (asked === '1' || asked === '0') preferences.set(FLAG, asked === '1');
  return preferences.get<boolean>(FLAG, false);
}

// The layers chosen on the OpenLayers map (their titles, 'yeti-map-layers-base' and 'yeti-map-layers-slopes'), read once
// for the shared map: it keeps the category of the base layer, and the slopes, under its own names. Once it has stored
// its own, the old ones are not read again. They are left in place for the OpenLayers map, which the flag brings back
export function migrateStoredLayers() {
  const yeti = getPreferences('Yeti');
  const base = yeti.get<unknown>('yeti-map-layers-base');
  const slopes = yeti.get<unknown>('yeti-map-layers-slopes');
  if (base === undefined && slopes === undefined) return;
  const own = getPreferences('DocumentMap');
  // what another tab stored since this one read it
  own.reload();
  if (own.get(`${YETI_SETTINGS_KEY}settings`) !== undefined) return;
  const known = new Set(mapSlopeLayers.map((layer) => layer.title));
  storeMapSettings(
    {
      category: typeof base === 'string' ? categoryOf(base) : undefined,
      slopes: Array.isArray(slopes) ? slopes.filter((title): title is string => known.has(title)) : [],
    },
    baseLayers[0].title,
    YETI_SETTINGS_KEY
  );
}
