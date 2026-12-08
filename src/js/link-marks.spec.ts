import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, ref } from 'vue';

import c2c from '@/js/apis/c2c';
import type { DocumentLinkMark } from '@/js/apis/c2c/schemas';
import {
  injectLinkMarks,
  linkMarkLabel,
  linkMarkRoute,
  linkMarkTitle,
  markLinks,
  provideLinkMarks,
  type LinkMarks,
} from '@/js/link-marks';

const gettext = (text: string) => text;

const mark = (url: string, extra: Partial<DocumentLinkMark> = {}): DocumentLinkMark => ({
  url,
  mark: 'broken',
  status: 'dead',
  review: null,
  error: null,
  http_status: null,
  final_url: null,
  last_checked_at: null,
  langs: ['fr'],
  fields: [],
  ...extra,
});

const marksOf = (...links: DocumentLinkMark[]): LinkMarks => new Map(links.map((link) => [link.url, link]));

describe('markLinks', () => {
  const render = (html: string) => {
    const container = document.createElement('div');
    container.innerHTML = html;
    return container;
  };

  it('adds a tag after each marked link, to the tab searched on its address', () => {
    const container = render(
      '<p><a href="http://dead.example/a">dead</a> <a href="https://ok.example/">ok</a> ' +
        '<a href="http://moved.example/?a=1&amp;b=2">moved</a></p>'
    );
    // the router takes the click (no page load)
    const open = vi.fn((_link: DocumentLinkMark, event: MouseEvent) => event.preventDefault());
    markLinks(
      container,
      marksOf(
        mark('http://dead.example/a'),
        mark('http://moved.example/?a=1&b=2', {
          mark: 'moved',
          status: 'moved',
          final_url: 'https://moved.example/',
        })
      ),
      gettext,
      open,
      (link) => '/tab?q=' + link.url
    );

    const tags = container.querySelectorAll<HTMLAnchorElement>('a.link-mark');
    expect([...tags].map((tag) => tag.textContent)).toEqual(['Broken link', 'Link moved']);
    expect(tags[0]!.previousElementSibling!.textContent).toBe('dead');
    expect(tags[0]!.classList).toContain('is-danger');
    expect(tags[1]!.classList).toContain('is-info');
    expect(tags[1]!.getAttribute('href')).toBe('/tab?q=http://moved.example/?a=1&b=2');
    expect(tags[1]!.title).toContain('Leads to: https://moved.example/');

    tags[0]!.dispatchEvent(new MouseEvent('click', { cancelable: true }));
    expect(open).toHaveBeenCalledWith(
      expect.objectContaining({ url: 'http://dead.example/a' }),
      expect.any(MouseEvent)
    );
  });

  it('replaces the marks of an earlier call, and removes them with none', () => {
    const container = render('<a href="http://dead.example/a">dead</a>');
    const marks = marksOf(mark('http://dead.example/a'));
    markLinks(container, marks, gettext, vi.fn(), (link) => link.url);
    markLinks(container, marks, gettext, vi.fn(), (link) => link.url);
    expect(container.querySelectorAll('a.link-mark')).toHaveLength(1);

    markLinks(container, new Map(), gettext, vi.fn(), (link) => link.url);
    expect(container.querySelectorAll('a.link-mark')).toHaveLength(0);
  });
});

describe('link mark texts', () => {
  it('labels each mark', () => {
    expect(linkMarkLabel(mark('a', { mark: 'doubtful', status: 'failing' }), gettext)).toBe('Doubtful link');
  });

  it('tells what the checker or a moderator saw', () => {
    expect(linkMarkTitle(mark('a', { http_status: 404 }), gettext)).toBe(
      'The page does not answer any more.\n404\nClick to see it in the external links tab.'
    );
    expect(linkMarkTitle(mark('a', { status: 'ok', review: 'gone' }), gettext)).toContain(
      'A moderator said it is not the right page any more.'
    );
    expect(linkMarkTitle(mark('a', { status: 'failing', error: 'tls' }), gettext)).toContain('tls');
  });

  it('leads to the external links tab, the links to check by hand for those', () => {
    expect(linkMarkRoute(mark('http://a.example/'))).toEqual({
      name: 'moderation',
      params: { tab: 'broken-links' },
      query: { kind: 'external', q: 'http://a.example/' },
    });
    expect(linkMarkRoute(mark('http://a.example/', { mark: 'hand' }))).toEqual({
      name: 'moderation',
      params: { tab: 'broken-links' },
      query: { kind: 'external', q: 'http://a.example/', view: 'hand' },
    });
  });

  it('tells why a link is to check by hand', () => {
    const link = mark('http://gallica.example/1', { mark: 'hand', status: 'unchecked', http_status: 403 });
    expect(linkMarkLabel(link, gettext)).toBe('To check by hand');
    expect(linkMarkTitle(link, gettext)).toContain('The link checker cannot read this site');
  });
});

describe('provideLinkMarks', () => {
  const mountWith = (target: () => { documentId: number; type: string } | null) => {
    let injected: ReturnType<typeof injectLinkMarks> = null;
    const Child = defineComponent({
      setup() {
        injected = injectLinkMarks();
        return () => h('span');
      },
    });
    const Parent = defineComponent({
      setup() {
        provideLinkMarks(target);
        return () => h(Child);
      },
    });
    mount(Parent);
    return () => injected!;
  };

  it('loads the marks of a collaborative document, and none for another one', async () => {
    const get = vi
      .spyOn(c2c.moderator, 'getDocumentExternalLinks')
      .mockImplementation(() => Promise.resolve({ data: { links: [mark('http://dead.example/a')] } }) as never);
    const target = ref<{ documentId: number; type: string } | null>({ documentId: 12, type: 'r' });
    const marks = mountWith(() => target.value);
    await flushPromises();
    expect(get).toHaveBeenCalledWith(12);
    expect([...marks().value.keys()]).toEqual(['http://dead.example/a']);

    // an outing: its links are not checked
    target.value = { documentId: 13, type: 'o' };
    await nextTick();
    await flushPromises();
    expect(get).toHaveBeenCalledTimes(1);
    expect(marks().value.size).toBe(0);

    // no more a moderator, or not the normal view
    target.value = { documentId: 12, type: 'r' };
    await flushPromises();
    target.value = null;
    await flushPromises();
    expect(marks().value.size).toBe(0);
    get.mockRestore();
  });

  it('keeps no marks when they fail to load', async () => {
    const get = vi
      .spyOn(c2c.moderator, 'getDocumentExternalLinks')
      .mockImplementation(() => Promise.reject(new Error('offline')) as never);
    const marks = mountWith(() => ({ documentId: 12, type: 'w' }));
    await flushPromises();
    expect(marks().value.size).toBe(0);
    get.mockRestore();
  });

  it('is not provided outside a document view', () => {
    let injected: ReturnType<typeof injectLinkMarks> | undefined;
    mount(
      defineComponent({
        setup() {
          injected = injectLinkMarks();
          return () => h('span');
        },
      })
    );
    expect(injected).toBeNull();
  });
});
