import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import c2c from '@/js/apis/c2c';
import { HttpError } from '@/js/apis/http';
import { httpResponse } from '@/js/apis/http-test-utils';
import {
  closeGoneLinkPreview,
  closeLinkPreview,
  keepLinkPreview,
  leaveLinkPreview,
  linkPreview,
  placeLinkPreview,
  previewOnHover,
} from '@/js/link-preview';

const answer = (id: number, type = 'r') =>
  httpResponse({
    data: { document_id: id, type, locales: [{ lang: 'fr', title: `Title ${id}` }], image: null },
    status: 200,
  });

// a new document for each link: the previews are kept from a test to the next
let nextId = 1000;
const get = vi.fn();

function addLink(documentType = 'route', id = nextId++) {
  const anchor = document.createElement('a');
  anchor.href = `/${documentType}s/${id}`;
  document.body.append(anchor);
  previewOnHover(anchor, { documentType, id, lang: 'fr', path: `/${documentType}s/${id}` });
  return { anchor, id };
}

// jsdom has no PointerEvent
const pointer = (anchor: Element, name: string, pointerType = 'mouse') =>
  anchor.dispatchEvent(Object.assign(new MouseEvent(name), { pointerType }));

const wait = async (ms: number) => {
  await vi.advanceTimersByTimeAsync(ms);
  await flushPromises();
};

describe('link-preview', () => {
  let hover = true;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    hover = true;
    vi.stubGlobal('matchMedia', () => ({ matches: hover }));
    get.mockReset().mockImplementation((url: string) => Promise.resolve(answer(Number(url.split('/')[2]))));
    vi.spyOn(c2c.http, 'get').mockImplementation(get);
  });

  afterEach(() => {
    closeLinkPreview();
    document.body.innerHTML = '';
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('opens once the mouse stayed on the link', async () => {
    const { anchor, id } = addLink();
    pointer(anchor, 'pointerenter');
    // its document is asked sooner
    await wait(79);
    expect(get).not.toHaveBeenCalled();
    await wait(1);
    expect(get.mock.calls[0][0]).toBe(`/routes/${id}/fr/preview`);
    await wait(219);
    expect(linkPreview.value).toBeNull();
    await wait(1);
    expect(get).toHaveBeenCalledTimes(1);
    expect(linkPreview.value).toMatchObject({ link: { anchor, id }, document: { document_id: id } });
  });

  it('asks nothing when the mouse only passes', async () => {
    const { anchor } = addLink();
    pointer(anchor, 'pointerenter');
    await wait(70);
    pointer(anchor, 'pointerleave');
    await wait(1000);
    expect(get).not.toHaveBeenCalled();
  });

  describe('the photo', () => {
    // the addresses loaded before the popup opens
    let loaded: string[];
    const withPhoto = (id: number, filename: string) =>
      httpResponse({
        data: { document_id: id, type: 'r', locales: [], image: { document_id: 5, filename } },
        status: 200,
      });

    beforeEach(() => {
      loaded = [];
      vi.spyOn(HTMLImageElement.prototype, 'src', 'set').mockImplementation(function (this: HTMLImageElement, src) {
        loaded.push(this.parentElement?.querySelector('source')?.srcset ?? '', src);
      });
    });

    it('loads before the popup opens, in the medium size', async () => {
      const { anchor, id } = addLink();
      get.mockResolvedValue(withPhoto(id, '1775368790_1.jpg'));
      pointer(anchor, 'pointerenter');
      await wait(100);
      expect(linkPreview.value).toBeNull();
      expect(loaded).toEqual([
        expect.stringMatching(/\/1775368790_1MI\.avif$/),
        expect.stringMatching(/\/1775368790_1MI\.jpg$/),
      ]);
    });

    it('is not loaded for a link left', async () => {
      let respond!: (response: unknown) => void;
      get.mockReturnValue(new Promise((resolve) => (respond = resolve)));
      const { anchor, id } = addLink();
      pointer(anchor, 'pointerenter');
      await wait(100);
      pointer(anchor, 'pointerleave');
      respond(withPhoto(id, '1775368790_2.jpg'));
      await wait(1000);
      expect(loaded).toEqual([]);
    });
  });

  it('asks nothing sooner when the browser saves data', async () => {
    vi.stubGlobal('navigator', { connection: { saveData: true } });
    const { anchor } = addLink();
    pointer(anchor, 'pointerenter');
    await wait(299);
    expect(get).not.toHaveBeenCalled();
    await wait(1);
    expect(linkPreview.value).not.toBeNull();
  });

  it('stays open on the popup, and closes after the mouse left', async () => {
    const { anchor } = addLink();
    pointer(anchor, 'pointerenter');
    await wait(300);
    pointer(anchor, 'pointerleave');
    await wait(200);
    keepLinkPreview();
    await wait(1000);
    expect(linkPreview.value).not.toBeNull();
    leaveLinkPreview();
    await wait(249);
    expect(linkPreview.value).not.toBeNull();
    await wait(1);
    expect(linkPreview.value).toBeNull();
  });

  it('opens sooner for the next link, and the end of the first one does not stop it', async () => {
    const [first, second, third] = [addLink(), addLink(), addLink()];
    pointer(first.anchor, 'pointerenter');
    await wait(300);
    pointer(first.anchor, 'pointerleave');
    await wait(200);
    pointer(second.anchor, 'pointerenter');
    // the first one closes meanwhile
    await wait(50);
    expect(linkPreview.value).toBeNull();
    await wait(70);
    expect(linkPreview.value?.link.id).toBe(second.id);

    closeLinkPreview();
    pointer(third.anchor, 'pointerenter');
    await wait(299);
    expect(linkPreview.value).toBeNull();
    await wait(1);
    expect(linkPreview.value?.link.id).toBe(third.id);
  });

  it('opens without its document when the answer is slow', async () => {
    let respond!: (response: unknown) => void;
    get.mockReturnValue(new Promise((resolve) => (respond = resolve)));
    const { anchor, id } = addLink();
    pointer(anchor, 'pointerenter');
    await wait(499);
    expect(linkPreview.value).toBeNull();
    await wait(1);
    expect(linkPreview.value).toMatchObject({ link: { id }, document: null });
    respond(answer(id));
    await flushPromises();
    expect(linkPreview.value?.document?.document_id).toBe(id);
  });

  it('does not show the answer of a link left', async () => {
    let respond!: (response: unknown) => void;
    get.mockReturnValue(new Promise((resolve) => (respond = resolve)));
    const { anchor, id } = addLink();
    pointer(anchor, 'pointerenter');
    await wait(300);
    pointer(anchor, 'pointerleave');
    await wait(250);
    respond(answer(id));
    await flushPromises();
    expect(linkPreview.value).toBeNull();
  });

  it('asks a preview once for a while', async () => {
    const { anchor } = addLink();
    const hoverAgain = async () => {
      pointer(anchor, 'pointerenter');
      await wait(300);
      closeLinkPreview();
    };
    await hoverAgain();
    await hoverAgain();
    expect(get).toHaveBeenCalledTimes(1);
    await wait(5 * 60 * 1000);
    await hoverAgain();
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('follows a merged document', async () => {
    get.mockResolvedValueOnce(httpResponse({ data: { redirects_to: 12, available_langs: ['fr'] }, status: 200 }));
    const { anchor } = addLink('book');
    pointer(anchor, 'pointerenter');
    await wait(300);
    expect(get.mock.calls[1][0]).toBe('/books/12/fr/preview');
    expect(linkPreview.value?.document?.document_id).toBe(12);
  });

  it.each([
    [404, 1],
    [500, 2],
  ])('has no popup on an error %i, asked %i time(s)', async (status, times) => {
    get.mockRejectedValue(new HttpError('error', 'ERR', {} as never, httpResponse({ data: {}, status }) as never));
    const { anchor } = addLink();
    for (let i = 0; i < 2; i++) {
      pointer(anchor, 'pointerenter');
      await wait(1000);
      expect(linkPreview.value).toBeNull();
    }
    expect(get).toHaveBeenCalledTimes(times);
  });

  it('is for the mouse only', async () => {
    const { anchor } = addLink();
    pointer(anchor, 'pointerenter', 'touch');
    await wait(1000);
    hover = false;
    pointer(anchor, 'pointerenter');
    await wait(1000);
    expect(get).not.toHaveBeenCalled();
  });

  it('opens on the keyboard focus, not on the one of a click', async () => {
    const { anchor } = addLink();
    const matches = vi.spyOn(anchor, 'matches').mockReturnValue(false);
    anchor.dispatchEvent(new FocusEvent('focus'));
    await wait(1000);
    expect(linkPreview.value).toBeNull();
    matches.mockReturnValue(true);
    anchor.dispatchEvent(new FocusEvent('focus'));
    await wait(300);
    expect(linkPreview.value).not.toBeNull();
    anchor.dispatchEvent(new FocusEvent('blur'));
    await wait(250);
    expect(linkPreview.value).toBeNull();
  });

  it('opens for a link focused while the previews loaded', async () => {
    const anchor = document.createElement('a');
    document.body.append(anchor);
    vi.spyOn(anchor, 'matches').mockImplementation((selector: string) => selector === ':focus-visible');
    previewOnHover(anchor, { documentType: 'route', id: nextId++, lang: 'fr', path: '/' });
    await wait(300);
    expect(linkPreview.value?.link.anchor).toBe(anchor);
  });

  it('stays open under the mouse when the keyboard leaves the link', async () => {
    const { anchor } = addLink();
    vi.spyOn(anchor, 'matches').mockReturnValue(true);
    anchor.dispatchEvent(new Event('focus'));
    await wait(300);
    // the mouse on the popup
    keepLinkPreview();
    anchor.dispatchEvent(new Event('blur'));
    await wait(1000);
    expect(linkPreview.value).not.toBeNull();
    leaveLinkPreview();
    await wait(250);
    expect(linkPreview.value).toBeNull();
  });

  it('closes when the keyboard leaves its link, with the mouse on another one', async () => {
    const hovered = addLink();
    const focused = addLink();
    vi.spyOn(focused.anchor, 'matches').mockReturnValue(true);
    pointer(hovered.anchor, 'pointerenter');
    await wait(300);
    focused.anchor.dispatchEvent(new Event('focus'));
    await wait(300);
    expect(linkPreview.value?.link.anchor).toBe(focused.anchor);
    focused.anchor.dispatchEvent(new Event('blur'));
    await wait(250);
    expect(linkPreview.value).toBeNull();
  });

  it('stays open when the keyboard leaves another link', async () => {
    const hovered = addLink();
    const other = addLink();
    pointer(hovered.anchor, 'pointerenter');
    await wait(300);
    pointer(hovered.anchor, 'pointerleave');
    keepLinkPreview();
    other.anchor.dispatchEvent(new Event('blur'));
    await wait(1000);
    expect(linkPreview.value?.link.anchor).toBe(hovered.anchor);
  });

  it('does not open after Escape, even while its document loads', async () => {
    let respond!: (response: unknown) => void;
    get.mockReturnValue(new Promise((resolve) => (respond = resolve)));
    const { anchor, id } = addLink();
    pointer(anchor, 'pointerenter');
    await wait(310);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    respond(answer(id));
    await wait(1000);
    expect(linkPreview.value).toBeNull();
  });

  it('closes when the link is clicked, or its text changes', async () => {
    const { anchor } = addLink();
    pointer(anchor, 'pointerenter');
    await wait(300);
    closeGoneLinkPreview();
    expect(linkPreview.value).not.toBeNull();
    anchor.remove();
    closeGoneLinkPreview();
    expect(linkPreview.value).toBeNull();
    document.body.append(anchor);

    pointer(anchor, 'pointerenter');
    await wait(100);
    anchor.addEventListener('click', (event) => event.preventDefault());
    anchor.click();
    await wait(1000);
    expect(linkPreview.value).toBeNull();

    // a link gone before its popup opens
    pointer(anchor, 'pointerenter');
    anchor.remove();
    await wait(1000);
    expect(linkPreview.value).toBeNull();
  });
});

describe('placeLinkPreview', () => {
  const page = { width: 1000, height: 800 };
  const popup = { width: 360, height: 300 };

  it('is under the link, or above it without room', () => {
    expect(placeLinkPreview({ left: 100, top: 100, bottom: 120 }, popup, page)).toEqual({
      above: false,
      left: 100,
      top: 128,
    });
    expect(placeLinkPreview({ left: 100, top: 600, bottom: 620 }, popup, page)).toEqual({
      above: true,
      left: 100,
      bottom: 208,
    });
    // no room on either side: the larger one
    expect(placeLinkPreview({ left: 100, top: 90, bottom: 110 }, popup, { width: 1000, height: 300 }).above).toBe(
      false
    );
  });

  it('stays above once it is', () => {
    const line = { left: 100, top: 400, bottom: 420 };
    expect(placeLinkPreview(line, { width: 360, height: 100 }, page).above).toBe(false);
    expect(placeLinkPreview(line, { width: 360, height: 100 }, page, true).above).toBe(true);
  });

  it('stays in the window', () => {
    expect(placeLinkPreview({ left: 900, top: 100, bottom: 120 }, popup, page).left).toBe(632);
    expect(placeLinkPreview({ left: -20, top: 100, bottom: 120 }, popup, page).left).toBe(8);
  });
});
