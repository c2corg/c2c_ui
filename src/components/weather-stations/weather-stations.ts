// What the UI says of the values of a weather station (docs/weather-stations.md of v6_api): their format, the time of
// France, whether a value is still the current one

// the time zone of every time shown
export const TIME_ZONE = 'Europe/Paris';

const HOUR = 60 * 60 * 1000;

// a value older than this is not the current one. The files of Météo-France are read once a day: by the next evening,
// the newest value of a station read by an observer in the morning is already a day and a half old
const STALE_AFTER: Record<string, number> = { meteofrance: 54 * HOUR };
const STALE_AFTER_DEFAULT = 36 * HOUR;

export const isStale = (time: string, provider: string, now = Date.now()) =>
  now - Date.parse(time) > (STALE_AFTER[provider] ?? STALE_AFTER_DEFAULT);

// the API gives the wind in m/s
export const kmh = (metresPerSecond: number) => metresPerSecond * 3.6;

// the eight points of the compass the wind comes from: 0 north, 1 north-east...
export const compassPoint = (degrees: number) => Math.round(degrees / 45) % 8;

// Intl wants a BCP 47 language: zh-CN, not zh_CN
const locale = (language?: string | null) => language?.replace('_', '-') || undefined;

export function formatNumber(value: number, language?: string | null, digits = 0) {
  const factor = 10 ** digits;
  // + 0: no "-0"
  const rounded = Math.round(value * factor) / factor + 0;
  return new Intl.NumberFormat(locale(language), { maximumFractionDigits: digits }).format(rounded);
}

export const formatSnowDepth = (cm: number, language?: string | null) => `${formatNumber(cm, language)}\u00a0cm`;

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

// a day of the axis of a chart: "Fri 18", or "18" where the room lacks
export const formatDay = (time: number, language: string | null | undefined, short: boolean) =>
  inParis(time, language, short ? { day: 'numeric' } : { weekday: 'short', day: 'numeric' });
