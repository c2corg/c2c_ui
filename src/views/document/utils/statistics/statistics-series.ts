// The series of the chart of the statistics page of an outing (OutingStatisticsView), and what it shows of them, kept
// on this device

import type { TrackProfile } from '@/js/geo/track-statistics';
import { getPreferences } from '@/js/vue-plugins/local-storage';

export type SeriesKey = 'elevation' | 'slope' | 'terrainSlope' | 'speed' | 'verticalSpeed' | 'pauses';
export type XMode = 'distance' | 'time' | 'moving';

export const SERIES_KEYS: SeriesKey[] = ['elevation', 'slope', 'terrainSlope', 'speed', 'verticalSpeed', 'pauses'];
export const X_MODES: XMode[] = ['distance', 'time', 'moving'];

// the series that need the time of the track
export const TIME_SERIES: SeriesKey[] = ['speed', 'verticalSpeed', 'pauses'];

export const SERIES_COLORS: Record<SeriesKey, string> = {
  elevation: '#e0362c',
  slope: '#f08c00',
  terrainSlope: '#8a5a2b',
  speed: '#1c7ed6',
  verticalSpeed: '#2b8a3e',
  pauses: '#868e96',
};

export type ChartSettings = { series: Record<SeriesKey, boolean>; xMode: XMode };

const DEFAULTS: ChartSettings = {
  series: { elevation: true, slope: false, terrainSlope: true, speed: false, verticalSpeed: false, pauses: true },
  xMode: 'distance',
};

const preferences = () => getPreferences('OutingStatistics');

/** The settings kept on this device, the defaults for what was never set (or what another version stored) */
export function loadChartSettings(): ChartSettings {
  const stored = preferences().get<Partial<ChartSettings>>('chart', {});
  const series = { ...DEFAULTS.series };
  for (const key of SERIES_KEYS) {
    const value = stored?.series?.[key];
    if (typeof value === 'boolean') series[key] = value;
  }
  const xMode = X_MODES.includes(stored?.xMode as XMode) ? (stored.xMode as XMode) : DEFAULTS.xMode;
  return { series, xMode };
}

export function storeChartSettings(settings: ChartSettings) {
  try {
    preferences().set('chart', settings);
  } catch {
    // no storage (a private window): the settings last as long as the page
  }
}

/** The x of each point of the profile, in km or seconds */
export function xValues(profile: TrackProfile, mode: XMode): number[] {
  if (mode === 'time' && profile.hasTime) return profile.cumulativeTime;
  if (mode === 'moving' && profile.hasTime) return profile.cumulativeMovingTime;
  return profile.distances;
}

/** A duration (seconds) as hours and minutes: 2:05 */
export function formatDuration(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
}
