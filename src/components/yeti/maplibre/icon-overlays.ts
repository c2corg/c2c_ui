// The five overlays of icons of Yeti
import type { FilterSpecification } from 'maplibre-gl';

import { type IconOverlayConfig, iconOverlay } from './icon-overlay';
import type { Translate } from './overlay';
import { dataAvalancheIcon, ffvlIcon, letterIcon, weatherStationIcon } from './overlay-icons';
import DataAvalancheSheet from './sheets/DataAvalancheSheet.vue';
import FfvlSheet from './sheets/FfvlSheet.vue';
import NetworkStationSheet from './sheets/NetworkStationSheet.vue';
import WeatherStationSheet from './sheets/WeatherStationSheet.vue';

import DataAvalancheLayerContent from '@/components/yeti/layers/DataAvalancheLayerContent.vue';
import { useYetixStore } from '@/components/yeti/yetix';
import type { WeatherStation } from '@/js/apis/c2c/schemas';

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
      snow: true,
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
      }),
      card: (properties) => ({
        component: DataAvalancheSheet,
        props: {
          properties,
          days: daysSince(String(properties.date)),
        },
      }),
    },
    {
      name: 'nivoses',
      id: 'yeti-nivoses',
      priority: 41,
      index: 4,
      snow: true,
      images: () => ({ default: weatherStationIcon(NIVOSES_COLOR) }),
      // several hundred stations: smaller on a map of the Alps, whole from zoom 10
      zoomedOut: 0.55,
      selector: ($t) => ({ title: $t('Weather stations'), image: 'nivose.png', small: true }),
      // some stations are at the same place (an automatic one and the observer's): the card then lets the user choose,
      // the one heard of last first
      card: (_properties, together) => {
        const stations = Yetix.nivoses as unknown as WeatherStation[];
        // the properties of a feature of the map lose their objects (latest, sensors): those of the store have them.
        // By id: the map may give a feature twice
        const choices = new Map(
          together.map((properties) => {
            const stationId = String(properties.id);
            const station = stations.find(({ id }) => id === stationId);
            return [stationId, { stationId, name: String(properties.name ?? ''), station }];
          })
        );
        const sorted = [...choices.values()].sort(
          (a, b) =>
            (b.station?.last_observation ?? '').localeCompare(a.station?.last_observation ?? '') ||
            a.name.localeCompare(b.name)
        );
        return {
          component: WeatherStationSheet,
          props: { ...sorted[0], choices: sorted.length > 1 ? sorted : undefined },
        };
      },
      unavailable: ($t) => $t('The weather stations are not available for now.'),
    },
    {
      name: 'romma',
      id: 'yeti-romma',
      priority: 42,
      index: 5,
      images: letterImages('romma', ROMMA_COLOR),
      selector: ($t) => ({ title: $t('ROMMA stations'), image: 'romma.png', small: true }),
      card: (properties) => ({
        component: NetworkStationSheet,
        props: { kind: 'romma', properties, title: String(properties.name ?? '') },
      }),
    },
    {
      name: 'flowcapt',
      id: 'yeti-flowcapt',
      priority: 43,
      index: 6,
      images: letterImages('flowcapt', FLOWCAPT_COLOR),
      selector: ($t) => ({ title: $t('FlowCapt sensors'), image: 'flowcapt.png', small: true }),
      card: (properties) => ({
        component: NetworkStationSheet,
        props: {
          kind: 'flowcapt',
          properties,
          title: `${properties.name} - ${properties.city}`,
        },
      }),
    },
    {
      name: 'ffvl',
      id: 'yeti-ffvl',
      priority: 44,
      index: 7,
      images: () => ({ default: ffvlIcon() }),
      selector: ($t) => ({ title: $t('FFVL beacons'), image: 'ffvl.png', small: true }),
      card: (properties) => ({ component: FfvlSheet, props: { properties } }),
    },
  ];
};

export const iconOverlays = ($gettext: Translate) => configs().map((config) => iconOverlay(config, $gettext));
