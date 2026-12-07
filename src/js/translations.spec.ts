import { describe, expect, it } from 'vitest';

import { messageKey, toDictionary } from './translations';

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
