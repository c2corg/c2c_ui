// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { interpolate, messageKey, messageParts, pluralIndex, toDictionary } from './translations';

describe('messageKey', () => {
  it('is short, and tells the contexts of a message apart', () => {
    expect(messageKey('Save')).toMatch(/^[0-9a-z]{1,7}$/);
    expect(messageKey('1', 'paragliding_ratings')).not.toBe(messageKey('1'));
    expect(messageKey('1', 'paragliding_ratings')).not.toBe(messageKey('1', 'access_times'));
    // no context: an empty one
    expect(messageKey('Save', '')).toBe(messageKey('Save'));
  });
});

describe('toDictionary', () => {
  it('keys the translations by message and context', () => {
    const dictionary = toDictionary({
      Save: 'Enregistrer',
      '1': { paragliding_ratings: 'P1', $$noContext: 'un' },
    });

    expect(dictionary).toEqual({
      [messageKey('Save')]: 'Enregistrer',
      [messageKey('1', 'paragliding_ratings')]: 'P1',
      [messageKey('1')]: 'un',
    });
  });

  it('leaves out the empty translations: their messages are shown as they are', () => {
    const dictionary = toDictionary({ Hello: '', Map: { 'Map layer': '', $$noContext: 'Carte' } });
    expect(dictionary).toEqual({ [messageKey('Map')]: 'Carte' });
  });

  it('keeps the forms of a plural translation, unless one of them is empty', () => {
    const dictionary = toDictionary({ '%{n} day': ['%{n} jour', '%{n} jours', '%{n} jours'], '%{n} copy': ['', 'x'] });
    expect(dictionary).toEqual({ [messageKey('%{n} day')]: ['%{n} jour', '%{n} jours', '%{n} jours'] });
  });

  it('fails on two messages with the same key, in any of the languages read', () => {
    const messagesByKey = new Map<string, string>();
    toDictionary({ Save: 'Enregistrer' }, messagesByKey);
    // the same message in another language
    toDictionary({ Save: 'Speichern' }, messagesByKey);
    messagesByKey.set(messageKey('Other'), 'Not other');

    expect(() => toDictionary({ Other: 'Autre' }, messagesByKey)).toThrow(/"Other" and "Not other" have the same key/);
  });

  it('fails on two messages with the same key when one of them has an empty translation', () => {
    const messagesByKey = new Map([[messageKey('Save'), 'Not save']]);
    expect(() => toDictionary({ Save: '' }, messagesByKey)).toThrow(/"Save" and "Not save" have the same key/);
  });
});

describe('interpolate', () => {
  it('replaces the placeholders that have a value', () => {
    expect(interpolate('%{n} of %{total}', { n: 3, total: '10' })).toBe('3 of 10');
    expect(interpolate('%{n} of %{total}', { n: 3 })).toBe('3 of %{total}');
    expect(interpolate('100%{', { n: 3 })).toBe('100%{');
    expect(interpolate('%{n}')).toBe('%{n}');
  });
});

describe('pluralIndex', () => {
  it('numbers the forms as Transifex does: the CLDR categories of the language, zero to other', () => {
    expect([1, 2, 1000000].map((n) => pluralIndex('fr', n))).toEqual([0, 2, 1]);
    expect([1, 2].map((n) => pluralIndex('eu', n))).toEqual([0, 1]);
    expect([1, 2, 3, 5].map((n) => pluralIndex('sl', n))).toEqual([0, 1, 2, 3]);
    expect([1, 3, 5, 1.5].map((n) => pluralIndex('ru', n))).toEqual([0, 1, 2, 3]);
    expect([1, 5].map((n) => pluralIndex('zh_CN', n))).toEqual([0, 0]);
  });
});

describe('messageParts', () => {
  it('cuts a message at its placeholders', () => {
    expect(messageParts('%{user} has created a new %{type}.')).toEqual([
      { text: '%{user}', placeholder: 'user' },
      { text: ' has created a new ' },
      { text: '%{type}', placeholder: 'type' },
      { text: '.' },
    ]);
  });
});
