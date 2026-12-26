// A new document filled from the url of its form, field by field, each given by its name:
//
//   /outings/add/fr?r=1000819&act=skitouring&date_start=2026-11-26&height_diff_up=930&title=Pointe%20de%20la%20Galise
//
// A value is parsed as its field's type and checked against its values and its limits. A value that does not fit is
// ignored, as if it was not given: the form opens anyway, and the user fills that field in. The associations (?r=,
// ?w=…) and ?act= are read by document-edition.ts.
//
// The place of a waypoint is not one of its fields (the map edits it): given in longitude and latitude, in degrees,
// both or neither:
//
//   /waypoints/add/fr?waypoint_type=summit&title=Le%20Buet&elevation=3096&lon=6.85276&lat=46.02535
//
// The track of an outing is given in the fragment instead, percent-encoded: #geom=<the text of a GPS file>. The
// fragment never reaches the server, which refuses a query string over 8 KB, when a track of a few hours is tens of KB
import type { LocationQuery } from 'vue-router';

import type Field from '@/js/constants/Field';
import { fromLonLat } from '@/js/geo/projection';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

// not a value of the document itself: its associations, a filter of the lists, the conditions per level
const SKIPPED_TYPES = ['document', 'dates', 'Array'];
// the language is the one of the form's url
const SKIPPED_FIELDS = ['lang'];
// the latitude where the square of Web Mercator ends: its maps show nothing beyond
const MAX_LATITUDE = 85.0511;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
// as InputDatetime writes it (YYYY-MM-DD[T]HH:mm:ssZ): 2026-10-24T09:00:00+02:00, its "+" percent-encoded (%2B)
const DATE_TIME = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(Z|[+-]([01]\d|2[0-3]):[0-5]\d)$/;

/** Fills the document from the query, its place included; returns the names of the fields it filled */
export function prefillFromQuery(document: C2cDocument, fields: Record<string, Field>, query: LocationQuery) {
  prefillPlace(document, query);
  const filled: string[] = [];
  for (const field of Object.values(fields)) {
    const text = queryText(query, field.name);
    if (text === undefined || SKIPPED_FIELDS.includes(field.name)) {
      continue;
    }

    // the document as filled so far: the dates come before the numbers, and give the maximum of a multi-day outing
    const value = parseQueryValue(field, text, document);
    if (value === undefined) {
      continue;
    }

    if (field.parent === 'document') {
      document[field.name] = value;
      filled.push(field.name);
    } else if (field.parent === 'locales' && document.locales?.[0]) {
      (document.locales[0] as Record<string, unknown>)[field.name] = value;
      filled.push(field.name);
    }
  }
  return filled;
}

// ?lon= and ?lat= as the point of a new waypoint, in the projection of the API
function prefillPlace(document: C2cDocument, query: LocationQuery) {
  if (document.type !== 'w' || !document.geometry) {
    return;
  }
  const lon = parseDegrees(queryText(query, 'lon'), 180);
  const lat = parseDegrees(queryText(query, 'lat'), MAX_LATITUDE);
  if (lon !== undefined && lat !== undefined) {
    document.geometry.geom = JSON.stringify({ type: 'Point', coordinates: fromLonLat([lon, lat]) });
  }
}

// Number() takes a blank for 0
function parseDegrees(text: string | undefined, max: number) {
  const degrees = text?.trim() ? Number(text) : NaN;
  return Math.abs(degrees) <= max ? degrees : undefined;
}

/** The value of a field from the text of its query parameter, or undefined when it does not fit the field */
export function parseQueryValue(field: Field, text: string, document: C2cDocument): unknown {
  if (SKIPPED_TYPES.includes(field.type)) {
    return undefined;
  }

  const allowed = field.values;
  if (allowed) {
    const values = field.multiple ? text.split(',') : [text];
    if (!values.every((value) => allowed.includes(value))) {
      return undefined;
    }
    return field.multiple ? values : text;
  }

  switch (field.type) {
    case 'number':
      return parseNumber(field, text, document);
    case 'date':
      return isDate(text) ? text : undefined;
    case 'date_time':
      return isDateTime(text) ? text : undefined;
    case 'boolean':
      return text === 'true' ? true : text === 'false' ? false : undefined;
    default:
      return fitsLength(field, text) ? text : undefined;
  }
}

function parseNumber(field: Field, text: string, document: C2cDocument) {
  const number = Number(text);
  if (!Number.isFinite(number)) {
    return undefined;
  }
  const max = field.maxFor(document);
  if ((field.min !== undefined && number < field.min) || (max !== undefined && number > max)) {
    return undefined;
  }
  return number;
}

// a day of the calendar: Date.parse() takes 2014-02-30 for 2014-03-02
function isDate(text: string) {
  if (!DATE.test(text)) {
    return false;
  }
  const date = new Date(text);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text;
}

function isDateTime(text: string) {
  const match = DATE_TIME.exec(text);
  return match !== null && isDate(match[1]!);
}

// the lengths Field.getError() checks
function fitsLength(field: Field, text: string) {
  const short =
    field.minLength !== undefined &&
    text.length < field.minLength &&
    (field.minLengthChinese === undefined || !/[\u3400-\u9FFF]/.test(text) || text.length < field.minLengthChinese);
  const long = field.maxLength !== undefined && text.length > field.maxLength;
  return !short && !long;
}

/**
 * The track given in the fragment of the form's url (#geom=…): the text of a GPS file, or null without one.
 *
 * The fragment as the address bar holds it (window.location.hash), still percent-encoded: the router decodes its own
 * (route.hash), after which an "&" of the GPS file would end the track. Not URLSearchParams either, which reads a "+"
 * as a space: a link written by hand can keep the "+" of its times (2026-10-24T09:00:00+02:00)
 */
export function trackFromHash(hash: string | undefined): string | null {
  const parameter = pageFragment(hash ?? '')
    .split('&')
    .find((part) => part.startsWith('geom='));
  if (parameter === undefined) {
    return null;
  }
  try {
    const track = decodeURIComponent(parameter.slice('geom='.length));
    return track === '' ? null : track;
  } catch {
    // a "%" not followed by two hexadecimal digits
    return null;
  }
}

// The fragment of the page, without its "#": in hash history (the GitHub Pages build), the address bar's fragment
// holds the route first, the page's fragment after a second "#" (#/outings/add/fr?date_start=…#geom=…)
function pageFragment(hash: string) {
  if (!hash.startsWith('#/')) {
    return hash.replace(/^#/, '');
  }
  const index = hash.indexOf('#', 1);
  return index < 0 ? '' : hash.slice(index + 1);
}

// The track of a form opened logged out waits in the tab's storage, not in the url of the sign-in (?redirect=): on
// camptocamp.org the sign-in goes through the forum, which takes that url back as a query (return_path=), too long
// with a track. The url comes back with an id in its fragment instead (#track=<id>), and only the form opened from it
// gets the track: a new outing started any other way does not, and forgets it.
const TRACK_ASIDE_KEY = 'c2c.edition.track';

type TrackAside = { id: string; fragment: string };

// the storage of the tab, or null: a browser that refuses it (cookies blocked) throws on reading window.sessionStorage
function tabStorage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** The url to come back to after the sign-in: when its fragment holds a track, the track is set aside for an id */
export function setTrackAside(fullPath: string, storage = tabStorage()): string {
  const hashIndex = fullPath.indexOf('#');
  if (hashIndex < 0 || storage === null) {
    return fullPath;
  }
  // still percent-encoded, as trackFromHash() reads it
  const fragment = fullPath.slice(hashIndex);
  if (trackFromHash(fragment) === null) {
    return fullPath;
  }
  const aside: TrackAside = { id: Math.random().toString(36).slice(2), fragment };
  try {
    storage.setItem(TRACK_ASIDE_KEY, JSON.stringify(aside));
  } catch {
    // no storage (full, or refused): the track stays in the url
    return fullPath;
  }
  return `${fullPath.slice(0, hashIndex)}#track=${aside.id}`;
}

/** The track set aside for the id of this fragment (#track=<id>), or null; another one is forgotten */
export function takeTrackSetAside(hash: string, storage = tabStorage()): string | null {
  const id = new URLSearchParams(pageFragment(hash)).get('track');
  let aside: Partial<TrackAside> | null;
  try {
    aside = JSON.parse(storage?.getItem(TRACK_ASIDE_KEY) ?? 'null');
  } catch {
    aside = null;
  }
  if (aside === null || id === null || aside.id !== id || typeof aside.fragment !== 'string') {
    forgetTrackSetAside(storage);
    return null;
  }
  // kept for this url: a reload of the form gives it again, as a track in the url would
  return trackFromHash(aside.fragment);
}

/** Forgets the track set aside: a new outing got its own, or none */
export function forgetTrackSetAside(storage = tabStorage()) {
  try {
    storage?.removeItem(TRACK_ASIDE_KEY);
  } catch {
    // nothing to forget in a storage that cannot be read
  }
}

// a parameter given twice keeps its first value; an empty one is not given
function queryText(query: LocationQuery, name: string) {
  const value = query[name];
  const text = Array.isArray(value) ? value[0] : value;
  return typeof text === 'string' && text !== '' ? text : undefined;
}
