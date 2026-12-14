import { describe, expect, it } from 'vitest';

import { archiveCopy, markArchiveLinks } from './archive-links';

describe('archiveCopy', () => {
  it('reads the date and page of a copy', () => {
    expect(archiveCopy('https://web.archive.org/web/20160423083526/http://www.example.com/a?b=1')).toEqual({
      year: '2016',
      date: '2016-04-23',
      original: 'http://www.example.com/a?b=1',
    });
    expect(archiveCopy('http://web.archive.org/web/2009id_/https://example.com/')).toEqual({
      year: '2009',
      date: null,
      original: 'https://example.com/',
    });
  });

  it('leaves other addresses', () => {
    expect(archiveCopy('https://web.archive.org/web/*/http://example.com/')).toBeNull();
    expect(archiveCopy('https://example.com/web.archive.org/web/2016/x')).toBeNull();
    expect(archiveCopy('https://archive.org/details/topo')).toBeNull();
  });
});

describe('markArchiveLinks', () => {
  const texts = {
    label: (copy: { year: string }) => `archive ${copy.year}`,
    title: (copy: { date: string | null; original: string }) => `${copy.date} ${copy.original}`,
  };

  it('tags the links to a copy, once', () => {
    const container = document.createElement('div');
    container.innerHTML =
      '<p><a href="https://web.archive.org/web/20160423083526/http://old.example/">old site</a> and ' +
      '<a href="https://example.com/">a site</a></p>';
    markArchiveLinks(container, texts);
    markArchiveLinks(container, texts);

    const tags = container.querySelectorAll('.archive-tag');
    expect(tags).toHaveLength(1);
    expect(tags[0]!.textContent).toBe('archive 2016');
    expect(tags[0]!.previousElementSibling!.textContent).toBe('old site');
    expect(container.querySelector('a')!.title).toBe('2016-04-23 http://old.example/');
  });
});
