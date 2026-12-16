// The five overlays of icons of Yeti
import type { FilterSpecification } from 'maplibre-gl';

import { type IconOverlayConfig, iconOverlay } from './icon-overlay';
import type { Translate } from './overlay';
import { dataAvalancheIcon, ffvlIcon, letterIcon } from './overlay-icons';
import DataAvalanchePopup from './popups/DataAvalanchePopup.vue';
import FfvlPopup from './popups/FfvlPopup.vue';
import LinkPopup from './popups/LinkPopup.vue';
import NivosePopup from './popups/NivosePopup.vue';

import DataAvalancheLayerContent from '@/components/yeti/layers/DataAvalancheLayerContent.vue';
import DataAvalancheLayerContentTitle from '@/components/yeti/layers/DataAvalancheLayerContentTitle.vue';
import { useYetixStore } from '@/components/yeti/yetix';

const DAY = 24 * 60 * 60 * 1000;
// how long an avalanche is shown as recent, and as of the season; after, only when all the history is asked for
export const DAYS_RECENT = 5;
export const DAYS_SEASON = 190;
export const COLOR_RECENT = 'hsl(31, 100%, 45%)';
export const COLOR_SEASON = 'hsl(51, 100%, 45%)';
export const COLOR_EXPIRED = 'lightgray';

// days from the date of the avalanche (YYYY-MM-DD) to the day of `now`, whatever the hour
export function daysSince(date: string, now = new Date()): number {
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((today - Date.parse(date)) / DAY);
}

export function avalancheAge(date: unknown, now = new Date()): 'recent' | 'season' | 'expired' {
  const days = daysSince(String(date), now);
  return days < DAYS_RECENT ? 'recent' : days < DAYS_SEASON ? 'season' : 'expired';
}

const letter = (name: string) => name.charAt(0).toUpperCase();
const letterImages = (name: string, color: string) => () => ({ default: letterIcon(letter(name), color) });

export const NIVOSES_COLOR = 'hsl(328, 95%, 50%)';
export const ROMMA_COLOR = 'hsl(185, 45%, 40%)';
export const FLOWCAPT_COLOR = 'hsl(112, 55%, 42%)';
export const FFVL_COLOR = 'red';
export const DATA_AVALANCHE_COLOR = 'hsl(51, 100%, 45%)';

const configs = (): IconOverlayConfig[] => {
  const Yetix = useYetixStore();
  return [
    {
      name: 'dataAvalanche',
      id: 'yeti-data-avalanche',
      priority: 40,
      index: 3,
      color: DATA_AVALANCHE_COLOR,
      images: () => ({
        recent: dataAvalancheIcon(COLOR_RECENT),
        season: dataAvalancheIcon(COLOR_SEASON),
        expired: dataAvalancheIcon(COLOR_EXPIRED),
      }),
      imageOf: (properties) => avalancheAge(properties.date),
      // the old ones only when all the history is asked for
      filter: (): FilterSpecification | undefined =>
        Yetix.dataAvalancheAll ? undefined : ['!=', ['get', 'icon'], 'yeti-data-avalanche-expired'],
      selector: ($t) => ({
        title: $t('Data-Avalanche'),
        image: 'data-avalanche.png',
        small: true,
        contentComponent: DataAvalancheLayerContent,
        contentTitleComponent: DataAvalancheLayerContentTitle,
      }),
      card: (properties) => ({
        component: DataAvalanchePopup,
        props: {
          properties,
          color: DATA_AVALANCHE_COLOR,
          days: daysSince(String(properties.date)),
        },
      }),
    },
    {
      name: 'nivoses',
      id: 'yeti-nivoses',
      priority: 41,
      index: 4,
      color: NIVOSES_COLOR,
      images: letterImages('nivoses', NIVOSES_COLOR),
      selector: ($t) => ({ title: $t('Nivose beacons'), image: 'nivose.png', small: true }),
      card: (properties) => ({ component: NivosePopup, props: { properties, color: NIVOSES_COLOR } }),
    },
    {
      name: 'romma',
      id: 'yeti-romma',
      priority: 42,
      index: 5,
      color: ROMMA_COLOR,
      images: letterImages('romma', ROMMA_COLOR),
      selector: ($t) => ({ title: $t('ROMMA stations'), image: 'romma.png', small: true }),
      card: (properties) => ({
        component: LinkPopup,
        props: { kind: 'romma', properties, color: ROMMA_COLOR, title: String(properties.name ?? '') },
      }),
    },
    {
      name: 'flowcapt',
      id: 'yeti-flowcapt',
      priority: 43,
      index: 6,
      color: FLOWCAPT_COLOR,
      images: letterImages('flowcapt', FLOWCAPT_COLOR),
      selector: ($t) => ({ title: $t('FlowCapt sensors'), image: 'flowcapt.png', small: true }),
      card: (properties) => ({
        component: LinkPopup,
        props: {
          kind: 'flowcapt',
          properties,
          color: FLOWCAPT_COLOR,
          title: `${properties.name} - ${properties.city}`,
        },
      }),
    },
    {
      name: 'ffvl',
      id: 'yeti-ffvl',
      priority: 44,
      index: 7,
      color: FFVL_COLOR,
      images: () => ({ default: ffvlIcon() }),
      selector: ($t) => ({ title: $t('FF Vol Libre'), image: 'ffvl.png', small: true }),
      card: (properties) => ({ component: FfvlPopup, props: { properties, color: FFVL_COLOR } }),
    },
  ];
};

// the card headers of the nivoses, ROMMA and FlowCapt are their names (the translations are in the popups)
export const iconOverlays = ($gettext: Translate) => configs().map((config) => iconOverlay(config, $gettext));
