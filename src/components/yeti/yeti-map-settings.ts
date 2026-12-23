// What Yeti keeps of its former OpenLayers map: the names of its settings on the shared map (C2cMap), and the layers
// chosen on the former one (#5648)
import { baseLayers, categoryOf, mapSlopeLayers } from '@/components/map/map-layers';
import {
  storedLayerCategory,
  storedMapDisplay,
  storeMapDisplay,
  storeMapSettings,
} from '@/components/map/map-url-state';
import { getPreferences } from '@/js/vue-plugins/local-storage';

// The prefix of the names the shared map keeps its settings under (the settingsKey of C2cMap): next to the other
// 'yeti-map-*' ones of the portal, apart from those of the document pages
export const YETI_SETTINGS_KEY = 'yeti-map-';
export const YETI_LAYER_PANEL_ID = 'yeti-layer-panel';

// The layers chosen on the former OpenLayers map (their titles, 'yeti-map-layers-base' and 'yeti-map-layers-slopes'),
// read once for the shared map: it keeps the base layer, its category and the slopes under its own names. Once it
// has stored its own, the old ones are not read again. They are left in place, harmless
export function migrateStoredLayers() {
  const yeti = getPreferences('Yeti');
  const base = yeti.get<unknown>('yeti-map-layers-base');
  const slopes = yeti.get<unknown>('yeti-map-layers-slopes');
  if (base === undefined && slopes === undefined) return;
  const own = getPreferences('DocumentMap');
  // what another tab stored since this one read it
  own.reload();
  if (own.get(`${YETI_SETTINGS_KEY}settings`) === undefined) {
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
  // The layer itself, also on the devices where only its category was read before: unless the user chose one since (its
  // category is then another one, or a layer is kept)
  if (
    typeof base === 'string' &&
    !storedMapDisplay(YETI_SETTINGS_KEY).base &&
    categoryOf(base) === (storedLayerCategory(YETI_SETTINGS_KEY) ?? categoryOf(baseLayers[0].title))
  ) {
    storeMapDisplay({ base }, YETI_SETTINGS_KEY);
  }
}
