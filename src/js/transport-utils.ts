// Helpers for the public transport tags found in OpenStreetMap, and for the days of the timetables
import { formatDay } from './calendar-date';

const NAMED_COLOURS: Record<string, string> = {
  black: '#000000',
  blue: '#0000ff',
  brown: '#a52a2a',
  green: '#008000',
  grey: '#808080',
  gray: '#808080',
  orange: '#ffa500',
  pink: '#ffc0cb',
  purple: '#800080',
  red: '#ff0000',
  white: '#ffffff',
  yellow: '#ffff00',
};

/**
 * Colour of a line as #rrggbb. OpenStreetMap contributors write hexadecimal colours, or the name of a basic colour;
 * anything else gives the fallback.
 */
export function normalizeColour(value: unknown, fallback: string): string {
  const colour = String(value ?? '')
    .trim()
    .toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(colour)) return colour;
  if (/^#[0-9a-f]{3}$/.test(colour)) return '#' + [...colour.slice(1)].map((digit) => digit + digit).join('');
  return NAMED_COLOURS[colour] ?? fallback;
}

/** Black or white, whichever reads best on the given #rrggbb background. */
export function readableTextColour(background: string) {
  const [red, green, blue] = [1, 3, 5].map((start) => parseInt(background.slice(start, start + 2), 16) / 255);
  return 0.299 * red + 0.587 * green + 0.114 * blue > 0.6 ? '#000000' : '#ffffff';
}

/**
 * Interval between two vehicles written the OpenStreetMap way: minutes ("30"), or hh:mm and hh:mm:ss. Gives a short
 * text such as "30 min" or "1 h 30", or null if the value is not understood.
 */
export function formatInterval(value: unknown): string | null {
  const text = String(value ?? '').trim();
  const clock = text.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  const minutes = clock ? Number(clock[1]) * 60 + Number(clock[2]) : /^\d+$/.test(text) ? Number(text) : 0;
  if (minutes <= 0) return null;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${String(rest).padStart(2, '0')}`;
}

/** The seasons a line runs in, from its seasonal tag; null all year round. */
export function seasonalKind(value: unknown): 'summer' | 'winter' | 'both' | 'seasonal' | null {
  const seasons = String(value ?? '')
    .toLowerCase()
    .split(';')
    .map((season) => season.trim());
  const summer = seasons.includes('summer');
  const winter = seasons.includes('winter');
  if (summer && winter) return 'both';
  if (summer) return 'summer';
  if (winter) return 'winter';
  return seasons.includes('yes') ? 'seasonal' : null;
}

/** "A, B" as ["A", "B"] */
export const splitLines = (value: unknown) =>
  String(value ?? '')
    .split(',')
    .map((line) => line.trim())
    .filter(Boolean);

const ARROW = /\s*(?:<=>|<->|<>|=>|->|[→⇒↔⇔])\s*|\s+>\s+/;

/**
 * Where a line goes, from the name OpenStreetMap gives it: "Bus Y02 : Annemasse → Sixt" as "Annemasse ↔ Sixt", its
 * number being shown beside. The ends only of a line that names many stops.
 */
export function lineTitle({ name = '', ref = '', rels = '' }: { name?: string; ref?: string; rels?: string }): string {
  const compact = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const [, prefix, rest] = name.match(/^([^:]{1,30}?)\s*:\s*(.+)$/) ?? [];
  const numbered =
    prefix && ((ref && compact(prefix).includes(compact(ref))) || /^(bus|ligne|line|tram|car)\b/i.test(prefix));
  const places = (numbered ? rest : name).split(ARROW).filter(Boolean);
  if (places.length < 2) return places[0] ?? '';
  const shown = places.length > 3 ? [places[0], places.at(-1)!] : places;
  // a relation per direction; a loop only has one
  return shown.join(splitLines(rels).length > 1 && places[0] !== places.at(-1) ? ' ↔ ' : ' → ');
}

/** "Gare Routière (Annemasse)", as Navitia writes the stops: the stop, and its town. */
export function splitTown(label: string | null | undefined): { name: string; town: string | null } {
  const [, name, town] = label?.match(/^(.+?)\s*\(([^()]+)\)$/) ?? [];
  return town ? { name, town } : { name: label ?? '', town: null };
}

/** Link of a website tag, only if it is an http(s) address. */
export function safeWebsite(value: unknown): string | null {
  try {
    const url = new URL(String(value ?? '').trim());
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

/** A local date as YYYY-MM-DD, the way the API takes days. */
export function isoDate(date: Date) {
  const pad = (number: number) => String(number).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The day `days` days after (or before) a YYYY-MM-DD day. */
export function addDays(day: string, days: number) {
  const [year, month, date] = day.split('-').map(Number);
  return isoDate(new Date(year, month - 1, date + days));
}

/** The Monday of the week of a YYYY-MM-DD day. */
export function mondayOf(day: string) {
  const [year, month, date] = day.split('-').map(Number);
  return addDays(day, -((new Date(year, month - 1, date).getDay() + 6) % 7));
}

/** "October 26 – November 1" in the given language. */
export function formatPeriod(first: string, last: string, language: string | undefined) {
  const format = new Intl.DateTimeFormat(language?.replace('_', '-'), {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
  // without the year that formatRange adds from a year to the next
  return first === last
    ? format.format(new Date(first))
    : [first, last].map((day) => format.format(new Date(day))).join(' – ');
}

/** Days of the week (1 for Monday) as "Mon–Fri" or "Mon, Tue, Thu", in the given language; null for all of them. */
export function formatWeekdays(days: number[], language: string | undefined): string | null {
  if (days.length === 7) return null;
  // the first of January 2024 is a Monday
  const name = (day: number) => formatDay(`2024-01-0${day}`, language?.replace('_', '-'), { weekday: 'short' });
  const runs: number[][] = [];
  for (const day of days) {
    const run = runs.at(-1);
    if (run && run.at(-1) === day - 1) run.push(day);
    else runs.push([day]);
  }
  return runs.flatMap((run) => (run.length > 2 ? [`${name(run[0])}–${name(run.at(-1)!)}`] : run.map(name))).join(', ');
}

type DayGroup<Item> = { key: string; days: number[]; items: Item[] };

// the days that most of the week has first, then from Monday to Sunday
const byDays = (a: { days: number[] }, b: { days: number[] }) => b.days.length - a.days.length || a.days[0] - b.days[0];

/** Trips that run on the same days, together: the columns of the timetable of a line. */
export function groupByDays<Item extends { days: number[] }>(items: Item[]): DayGroup<Item>[] {
  const groups = new Map<string, DayGroup<Item>>();
  for (const item of items) {
    const key = item.days.join('');
    const group = groups.get(key) ?? { key, days: item.days, items: [] };
    group.items.push(item);
    groups.set(key, group);
  }
  return [...groups.values()].sort(byDays);
}

/** Days with all the same departures, together, each day being in one group: what to read on a day at a stop. */
export function sameTimesByDays<Item extends { days: number[] }>(items: Item[]): DayGroup<Item>[] {
  const groups = new Map<string, DayGroup<Item>>();
  for (const day of [1, 2, 3, 4, 5, 6, 7]) {
    const indices = items.flatMap((item, index) => (item.days.includes(day) ? [index] : []));
    if (!indices.length) continue;
    const group = groups.get(indices.join()) ?? { key: String(day), days: [], items: indices.map((i) => items[i]) };
    group.days.push(day);
    groups.set(indices.join(), group);
  }
  return [...groups.values()].sort((a, b) => a.days[0] - b.days[0]);
}

/** "Monday, October 26" in the given language. */
export const formatTimetableDay = (day: string, language: string | undefined) =>
  formatDay(day, language?.replace('_', '-'), { weekday: 'long', day: 'numeric', month: 'long' });

const MODE_ICONS: Record<string, string> = {
  bus: 'bus',
  trolleybus: 'bus',
  tram: 'tram',
  light_rail: 'tram',
  subway: 'tram',
  monorail: 'tram',
  train: 'train',
};

/** The name of the icon (in assets/img/boxes) of a mode of transport */
export const modeIcon = (mode: string | undefined) => MODE_ICONS[mode ?? ''] ?? 'public_transport';

/** The first and the last day that the timetables are asked for (YYYY-MM-DD): from today, on a year */
export const timetableDays = (today = isoDate(new Date())): [string, string] => [today, addDays(today, 365)];
