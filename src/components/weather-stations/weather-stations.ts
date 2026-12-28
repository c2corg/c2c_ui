// What the UI says of the values of a weather station (docs/weather-stations.md of v6_api): their format, the time of
// France, whether a value is still the current one
import type { WeatherStation } from '@/js/apis/c2c/schemas';

// the time zone of every time shown
export const TIME_ZONE = 'Europe/Paris';

const HOUR = 60 * 60 * 1000;

// a value older than this is not the current one. A station read by an observer, and the files of Météo-France, are read
// once a day: by the next evening, the newest value of one read in the morning is already a day and a half old
const STALE_AFTER = 36 * HOUR;
const STALE_AFTER_DAILY = 54 * HOUR;

export const isStale = (
  time: string,
  { provider, kind }: Pick<WeatherStation, 'provider' | 'kind'>,
  now = Date.now()
) => now - Date.parse(time) > (kind === 'manual' || provider === 'meteofrance' ? STALE_AFTER_DAILY : STALE_AFTER);

// the API gives the wind in m/s
export const kmh = (metresPerSecond: number) => metresPerSecond * 3.6;

// the eight points of the compass the wind comes from: 0 north, 1 north-east...
export const compassPoint = (degrees: number) => Math.round(degrees / 45) % 8;

// the labels of the points of `compassPoint`
export const compassLabels = ($gettext: (text: string, context: string) => string) => [
  $gettext('N', 'wind direction'),
  $gettext('NE', 'wind direction'),
  $gettext('E', 'wind direction'),
  $gettext('SE', 'wind direction'),
  $gettext('S', 'wind direction'),
  $gettext('SW', 'wind direction'),
  $gettext('W', 'wind direction'),
  $gettext('NW', 'wind direction'),
];

// the point of the compass of a wind, none for a calm: Météo-France writes it 0 (north is 360), which a speed shown as
// 0 must not turn into a north wind
export const windFrom = (speed: number, degrees: number | null | undefined) =>
  typeof degrees === 'number' && Math.round(kmh(speed)) > 0 ? compassPoint(degrees) : null;

// Intl wants a BCP 47 language: zh-CN, not zh_CN
const locale = (language?: string | null) => language?.replace('_', '-') || undefined;

export function formatNumber(value: number, language?: string | null, digits = 0) {
  const factor = 10 ** digits;
  // + 0: no "-0"
  const rounded = Math.round(value * factor) / factor + 0;
  return new Intl.NumberFormat(locale(language), { maximumFractionDigits: digits }).format(rounded);
}

export const formatSnowDepth = (cm: number, language?: string | null) => `${formatNumber(cm, language)}\u00a0cm`;

// a change of the snow depth, with its sign: "+12 cm", "−5 cm", "0 cm"
export function formatSnowChange(cm: number, language?: string | null) {
  return `${signed(cm, language)}\u00a0cm`;
}

const signed = (value: number, language?: string | null) => {
  const rounded = Math.round(value);
  const sign = rounded > 0 ? '+' : rounded < 0 ? '\u2212' : '';
  return `${sign}${formatNumber(Math.abs(rounded), language)}`;
};

// the changes over 24 hours and over 7 days in one figure, "+8 / +32 cm", a dash for the one not known
export const formatSnowChanges = (
  day: number | null | undefined,
  week: number | null | undefined,
  language?: string | null
) => `${[day, week].map((cm) => (typeof cm === 'number' ? signed(cm, language) : '\u2013')).join(' / ')}\u00a0cm`;

export const formatPrecipitation = (mm: number, language?: string | null) => `${formatNumber(mm, language, 1)}\u00a0mm`;

// when the sum over 24 hours ends: the API says it in `latest`, beside the value in the properties
export const precipitationTime = ({ latest }: Pick<WeatherStation, 'latest'>) => latest?.precipitation_24h?.time;

export const formatTemperature = (celsius: number, language?: string | null) =>
  `${formatNumber(celsius, language, 1)}\u00a0°C`;

export const formatWindSpeed = (metresPerSecond: number, language?: string | null) =>
  `${formatNumber(kmh(metresPerSecond), language)}\u00a0km/h`;

const inParis = (date: number, language: string | null | undefined, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(locale(language), { timeZone: TIME_ZONE, ...options }).format(date);

// 24 Dec, 04:00, with the year when it is not the current one
export function formatTime(time: string | number, language?: string | null, now = Date.now()) {
  const date = typeof time === 'string' ? Date.parse(time) : time;
  const year = (value: number) => inParis(value, 'en', { year: 'numeric' });
  return inParis(date, language, {
    day: 'numeric',
    month: 'short',
    ...(year(date) === year(now) ? {} : { year: 'numeric' }),
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
}

// 24 Dec
export const formatShortDay = (time: string, language?: string | null) =>
  inParis(Date.parse(time), language, { day: 'numeric', month: 'short' });

// a day of the axis of a chart: "Fri 18", or "18" where the room lacks
export const formatDay = (time: number, language: string | null | undefined, short: boolean) =>
  inParis(time, language, short ? { day: 'numeric' } : { weekday: 'short', day: 'numeric' });

// the hash of the link to one station on the page of the snow stations: #station=meteofrance:06073005
const STATION_HASH = '#station=';
export const stationHash = (id: string) => `${STATION_HASH}${id}`;
export const stationOfHash = (hash: string) =>
  hash.startsWith(STATION_HASH) ? hash.slice(STATION_HASH.length) : undefined;
