import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { h } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

import LinkPreview from './LinkPreview.vue';

import { type DocumentPreview, linkPreview } from '@/js/link-preview';
import { stripMarkdown, uppercaseFirstLetter } from '@/js/vue-plugins/filters';

const page = { render: () => h('div') };

async function show(documentType: string, document: object | null) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: page },
      { path: '/:type/:id', component: page },
    ],
  });
  await router.push('/');
  const anchor = window.document.createElement('a');
  window.document.body.append(anchor);
  // jsdom has no layout
  Object.defineProperty(window.document.documentElement, 'clientWidth', { value: 1000, configurable: true });
  anchor.getClientRects = () => [{ left: 50, top: 100, bottom: 120 }] as never;
  linkPreview.value = {
    link: { anchor, line: 0, documentType, id: 12, lang: 'en', path: `/${documentType}s/12` },
    document: document as DocumentPreview,
  };
  const wrapper = mount(LinkPreview, {
    global: {
      plugins: [router],
      stubs: {
        transition: false,
        'document-rating': { template: '<i class="rating" />' },
        thumbnail: { props: ['img', 'size'], template: '<img class="photo" :src="img.filename" />' },
        ...Object.fromEntries(
          [
            'icon-document',
            'icon-waypoint-type',
            'icon-ratings',
            'icon-height-diff-up',
            'icon-activity',
            'fa-icon',
          ].map((name) => [name, true])
        ),
      },
      config: {
        globalProperties: {
          $gettext: (text: string, context?: string) => (context ? `${context}:${text}` : text),
          $filters: { stripMarkdown, uppercaseFirstLetter },
          $dateUtils: { toLocalizedString: (date: string) => `date:${date}` },
          $documentUtils: {
            getDocumentTitle: (doc: DocumentPreview) => doc.locales![0].title,
            getSortedAreaList: () => 'Mont-Blanc',
          },
        } as never,
      },
    },
  });
  await flushPromises();
  return { wrapper, router, anchor };
}

const locales = (summary: string | null = null) => [{ lang: 'en', title: 'A title', summary }];
const text = (wrapper: { text: () => string }) => wrapper.text().replace(/\s+/g, ' ');

describe('LinkPreview', () => {
  afterEach(() => {
    linkPreview.value = null;
    window.document.body.innerHTML = '';
  });

  it('shows a route, its photo under the text', async () => {
    const { wrapper } = await show('route', {
      document_id: 12,
      type: 'r',
      locales: locales('A **fine** ridge'),
      activities: ['snow_ice_mixed'],
      global_rating: 'AD',
      elevation_max: 4001,
      height_diff_up: 700,
      image: { document_id: 3, filename: 'photo.jpg', width: 10, height: 10 },
    });
    const popup = wrapper.find('a.link-preview');
    expect(popup.attributes('href')).toBe('/routes/12');
    expect(popup.attributes('style')).toContain('left: 50px');
    expect(popup.attributes('style')).toContain('top: 128px');
    expect(text(popup)).toBe('A title Route · Mont-Blanc 4001 m 700 m A fine ridge');
    expect(popup.find('.rating').exists()).toBe(true);
    expect(popup.element.lastElementChild!.className).toContain('photo');
  });

  it('shows the facts of the other types', async () => {
    const outing = await show('outing', {
      locales: locales(),
      activities: ['hiking'],
      date_end: '2026-07-12',
      author: { name: 'Ann' },
      condition_rating: 'good',
    });
    expect(text(outing.wrapper)).toBe('A title Outing · Mont-Blanc date:2026-07-12 Ann');
    expect(outing.wrapper.find('.rating').exists()).toBe(false);

    const hut = await show('waypoint', {
      locales: locales(),
      waypoint_type: 'hut',
      elevation: 3375,
      hut_category: 'wardened',
    });
    expect(text(hut.wrapper)).toBe(
      'A title Waypoint_types:hut · Mont-Blanc 3375 m custodianship_types:accessible_when_wardened'
    );

    const article = await show('article', { locales: locales(), categories: ['technical', 'gear'] });
    expect(text(article.wrapper)).toBe('A title Article · article_categories:technical, article_categories:gear');
    expect(article.wrapper.find('.link-preview-facts').exists()).toBe(false);
  });

  it('shows the whole cover of a book', async () => {
    const { wrapper } = await show('book', {
      locales: locales(),
      book_types: ['topo'],
      author: 'Rébuffat',
      image: { document_id: 4, filename: 'cover.jpg' },
    });
    expect(text(wrapper)).toBe('A title Book · book_types:topo Rébuffat');
    expect(wrapper.find('.link-preview-photo').classes()).toContain('is-cover');
  });

  it('shows an image whole, with who made it', async () => {
    const image = { document_id: 12, filename: 'summit.jpg' };
    const titled = await show('image', {
      locales: locales('At dawn'),
      date_time: '2026-07-12T06:00:00',
      author: 'Ann',
      creator: { name: 'Bob' },
      image,
    });
    expect(text(titled.wrapper)).toBe('A title Image · Mont-Blanc date:2026-07-12T06:00:00 Ann At dawn');
    expect(titled.wrapper.find('.link-preview-photo').classes()).toContain('is-image');

    const untitled = await show('image', {
      locales: [{ lang: 'en', title: '' }],
      author: null,
      creator: { name: 'Bob' },
      image,
    });
    expect(text(untitled.wrapper)).toBe('Image · Mont-Blanc Bob');
    expect(untitled.wrapper.find('.link-preview-title').exists()).toBe(false);
  });

  it('shows that a photo is coming, until it is loaded', async () => {
    const image = { document_id: 6, filename: 'photo.jpg' };
    const { wrapper } = await show('route', { locales: locales(), image });
    const icon = () => wrapper.find('.link-preview-photo-icon').exists();
    expect(icon()).toBe(true);
    expect(wrapper.find('.link-preview-photo').classes()).toContain('is-loading');
    await wrapper.find('.photo').trigger('load');
    expect(icon()).toBe(false);
    expect(wrapper.find('.link-preview-photo').classes()).not.toContain('is-loading');

    // the popup of another link to the same document: its image loads again
    linkPreview.value = { ...linkPreview.value!, link: { ...linkPreview.value!.link } };
    await flushPromises();
    expect(icon()).toBe(true);
  });

  it('has no empty band for an image that cannot be shown', async () => {
    const { wrapper } = await show('book', { locales: locales(), image: { document_id: 5, filename: 'gone.jpg' } });
    const image = wrapper.find('.photo');
    // the AVIF one first: the thumbnail then tries the basic one
    Object.defineProperty(image.element, 'currentSrc', { value: 'https://media/goneMI.avif', configurable: true });
    await image.trigger('error');
    expect(wrapper.find('.photo').exists()).toBe(true);
    Object.defineProperty(image.element, 'currentSrc', { value: 'https://media/goneMI.jpg' });
    await image.trigger('error');
    expect(wrapper.find('.link-preview-photo').exists()).toBe(false);

    // tried again the next time
    const again = linkPreview.value!;
    linkPreview.value = null;
    await flushPromises();
    linkPreview.value = { ...again, link: { ...again.link } };
    await flushPromises();
    expect(wrapper.find('.photo').exists()).toBe(true);
  });

  it('shows the rating of a route with an exposition only', async () => {
    const { wrapper } = await show('route', { locales: locales(), hiking_mtb_exposition: 'E3' });
    expect(wrapper.find('.rating').exists()).toBe(true);
  });

  it('does not change side when its document comes', async () => {
    const { wrapper, anchor } = await show('route', null);
    // 768 px high: room for the grey lines under the link, not for the whole popup
    anchor.getClientRects = () => [{ left: 50, top: 500, bottom: 520 }] as never;
    window.dispatchEvent(new Event('scroll'));
    await flushPromises();
    expect(wrapper.find('.is-above').exists()).toBe(true);
    linkPreview.value = { ...linkPreview.value!, document: { locales: locales() } as DocumentPreview };
    await flushPromises();
    expect(wrapper.find('.is-above').exists()).toBe(true);
  });

  it('shows grey lines while its document loads', async () => {
    const { wrapper } = await show('route', null);
    expect(wrapper.findAll('.link-preview-skeleton')).toHaveLength(4);
  });

  it('leads to the document', async () => {
    const { wrapper, router } = await show('route', { locales: locales() });
    await wrapper.find('a').trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.path).toBe('/routes/12');
    expect(linkPreview.value).toBeNull();
  });

  it('closes on Escape, on another page, and without its link', async () => {
    const { router } = await show('route', { locales: locales() });
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(linkPreview.value).toBeNull();

    await show('route', { locales: locales() });
    await router.push('/routes/13');
    await flushPromises();
    expect(linkPreview.value).toBeNull();

    const { anchor } = await show('route', { locales: locales() });
    anchor.remove();
    window.dispatchEvent(new Event('scroll'));
    expect(linkPreview.value).toBeNull();
  });

  it('listens to nothing once unmounted', async () => {
    const { wrapper } = await show('route', { locales: locales() });
    const remove = vi.spyOn(window, 'removeEventListener');
    wrapper.unmount();
    expect(remove.mock.calls.map(([name]) => name)).toEqual(expect.arrayContaining(['scroll', 'resize']));
    remove.mockRestore();
  });
});
