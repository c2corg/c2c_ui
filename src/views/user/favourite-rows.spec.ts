// @vitest-environment node
// The state of an offline copy, as its tags and badges show it
import { describe, expect, it } from 'vitest';

import { copyStateOf, formatPercent } from './favourite-rows';

import { OFFLINE_MODE, ONLINE_MODE, type SavedEntry } from '@/pwa/offline-store';

const DAY = 24 * 3600 * 1000;

const copy = (daysAgo: number, assets: Partial<NonNullable<SavedEntry['assets']>> = {}) =>
  ({
    type: 'route',
    id: 12,
    lang: 'fr',
    title: 'Arête',
    data: { document_id: 12 },
    folderId: null,
    mode: OFFLINE_MODE,
    downloadedAt: Date.now() - daysAgo * DAY,
    assets: { done: true, failed: 0, ...assets },
  }) as SavedEntry;

describe('copy state', () => {
  it('is fresh for a week, old (yellow) until 30 days, very old (light red) after', () => {
    expect(copyStateOf(copy(2))).toBe('fresh');
    expect(copyStateOf(copy(10))).toBe('old');
    expect(copyStateOf(copy(40))).toBe('very-old');
  });

  it('is incomplete when a file is missing or the download stopped halfway, whatever its age', () => {
    expect(copyStateOf(copy(2, { failed: 1 }))).toBe('incomplete');
    expect(copyStateOf(copy(40, { missing: 3 }))).toBe('incomplete');
    expect(copyStateOf(copy(0, { done: false }))).toBe('incomplete');
  });

  it('is none while the copy is downloaded, nor for a favourite without a copy', () => {
    expect(copyStateOf(copy(0, { done: false }), true)).toBeNull();
    expect(copyStateOf(copy(40), true)).toBeNull();
    expect(copyStateOf({ ...copy(0), mode: ONLINE_MODE, data: null })).toBeNull();
    expect(copyStateOf(null)).toBeNull();
  });
});

describe('percent', () => {
  it('is written as the language writes it', () => {
    expect(formatPercent(42, 'en')).toBe('42%');
    // a no-break space in French (narrow or not, depending on the ICU data)
    expect(formatPercent(42, 'fr')).toMatch(/^42[\u00a0\u202f]%$/);
  });
});
