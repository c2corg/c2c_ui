// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { linkMarkup, parseInsertedLink, type LinkInput } from './link-helper';

const input = (changes: Partial<LinkInput>): LinkInput => ({
  tab: 'document',
  target: null,
  targetPath: null,
  targetTitle: '',
  url: '',
  address: null,
  resolved: null,
  label: '',
  ...changes,
});

const hut = { target: { type: 'w', document_id: 104115 }, targetPath: 'waypoints', targetTitle: 'Refuge des Écrins' };

describe('linkMarkup', () => {
  it('writes nothing before a document is chosen', () => {
    expect(linkMarkup(input({}))).toBeNull();
  });

  it('links a document with the words given, else its title', () => {
    expect(linkMarkup(input({ ...hut, label: 'refuge des Écrins' }))).toEqual({
      written: '[[waypoints/104115|refuge des Écrins]]',
      pending: null,
    });
    expect(linkMarkup(input({ ...hut, label: '  ' }))!.written).toBe('[[waypoints/104115|Refuge des Écrins]]');
  });

  it('keeps out of the label what would end the link', () => {
    expect(linkMarkup(input({ ...hut, label: 'le [refuge]\ndes Écrins' }))!.written).toBe(
      '[[waypoints/104115|le refuge des Écrins]]'
    );
  });

  it('writes an address of another site as a web link', () => {
    expect(linkMarkup(input({ tab: 'address', url: ' https://example.org/a ', label: 'the [map]' }))).toEqual({
      written: '[the map](https://example.org/a)',
      pending: null,
    });
    expect(linkMarkup(input({ tab: 'address', url: 'https://example.org/a' }))!.written).toBe(
      '[https://example.org/a](https://example.org/a)'
    );
    expect(linkMarkup(input({ tab: 'address', url: '' }))).toBeNull();
  });

  it('writes an address of the site as a link to its document, with its anchor', () => {
    const url = 'https://www.camptocamp.org/routes/53811/fr/dome-de-neige#descente';
    const address = { documentId: 53811, anchor: 'descente' };
    const resolved = { link: 'routes/53811', title: 'Dôme de Neige des Écrins : Versant N' };
    expect(linkMarkup(input({ tab: 'address', url, address, resolved }))).toEqual({
      written: '[[routes/53811#descente|Dôme de Neige des Écrins : Versant N]]',
      pending: null,
    });
    expect(linkMarkup(input({ tab: 'address', url, address, resolved, label: 'la descente' }))!.written).toBe(
      '[[routes/53811#descente|la descente]]'
    );
  });

  it('writes an address of the site not known yet as a web link, to make internal later', () => {
    const url = 'https://www.camptocamp.org/waypoints/104115';
    const address = { documentId: 104115, anchor: null };
    expect(linkMarkup(input({ tab: 'address', url, address, label: 'le refuge' }))).toEqual({
      written: `[le refuge](${url})`,
      pending: { address, label: 'le refuge' },
    });
    expect(linkMarkup(input({ tab: 'address', url, address }))!.pending).toEqual({ address, label: null });
  });
});

describe('parseInsertedLink', () => {
  it('opens an address selected in the address tab', () => {
    expect(parseInsertedLink(' https://www.camptocamp.org/routes/53811 ')).toEqual({
      tab: 'address',
      url: 'https://www.camptocamp.org/routes/53811',
      search: '',
      label: '',
    });
  });

  it('searches the words selected, and displays them', () => {
    expect(parseInsertedLink('refuge des Écrins')).toEqual({
      tab: 'document',
      url: '',
      search: 'refuge des Écrins',
      label: 'refuge des Écrins',
    });
    expect(parseInsertedLink('')).toEqual({ tab: 'document', url: '', search: '', label: '' });
  });

  it('does not search a long text or several lines', () => {
    expect(parseInsertedLink('a\nb').search).toBe('');
    expect(parseInsertedLink('x'.repeat(81)).search).toBe('');
  });
});
