// What the page of the conditions remembers in the browser: the starred massifs and the altitude chosen. The storage can
// be missing or refuse writes (private window, blocked site data): the page works without it.
import { isAltitude } from './conditions-query';

import { getPreferences } from '@/js/vue-plugins/local-storage';

const preferences = () => getPreferences('Conditions');

function write(key: string, value: unknown) {
  try {
    preferences().set(key, value);
  } catch {
    // not remembered
  }
}

export function readStars(): string[] {
  const stars: unknown = preferences().get('stars');
  return Array.isArray(stars) ? stars.filter((id) => typeof id === 'string') : [];
}

export const writeStars = (ids: string[]) => write('stars', ids);

export function readAltitude(): number | undefined {
  const altitude: unknown = preferences().get('altitude');
  return isAltitude(altitude) ? altitude : undefined;
}

export const writeAltitude = (altitude: number) => write('altitude', altitude);
