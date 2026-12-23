// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { parseSiteDocumentAddress, wikilink } from './site-links';

describe('site links', () => {
  it.each([
    ['https://www.camptocamp.org/routes/123/fr/la-voie', { documentId: 123, anchor: null }],
    ['http://camptocamp.org/summits/12', { documentId: 12, anchor: null }],
    ['  https://m.camptocamp.org/outings/5/ ', { documentId: 5, anchor: null }],
    ['https://www.camptocamp.org/routes/1?tab=x#acces', { documentId: 1, anchor: 'acces' }],
  ])('reads the document of %j', (text, expected) => {
    expect(parseSiteDocumentAddress(text)).toEqual(expected);
  });

  it.each([
    'https://www.camptocamp.org/routes/1/history/fr',
    'https://www.camptocamp.org/notadocument/1',
    'https://www.camptocamp.org/routes?bbox=1,2,3,4',
    'https://forum.camptocamp.org/t/1',
    'https://www.camptocamp.org.example.com/routes/1',
    'https://www.camptocamp.org/routes/1#Acces',
    'see https://www.camptocamp.org/routes/1',
    'https://www.camptocamp.org/routes/99999999999',
  ])('is not a page of a document: %j', (text) => {
    expect(parseSiteDocumentAddress(text)).toBeNull();
  });

  it('writes the [[...]], the label without what would end it', () => {
    expect(wikilink('routes/1', null, 'La voie')).toBe('[[routes/1|La voie]]');
    expect(wikilink('routes/1', 'acces', 'a [b]\nc')).toBe('[[routes/1#acces|a b c]]');
    expect(wikilink('routes/1', null, '  ')).toBe('[[routes/1|routes/1]]');
  });
});
