import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { h, nextTick, ref } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

import Markdown from './Markdown.vue';

import c2c from '@/js/apis/c2c';
import { LINK_MARKS_KEY, type LinkMarks } from '@/js/link-marks';
import * as linkPreviewLoader from '@/js/link-preview-loader';
import { loadSanitizer } from '@/js/sanitizer';

// '@/js/config' reads CAMPTOCAMP_CONFIG, a constant injected by Vite (see vite.config.ts)
const config = vi.hoisted(() => ({
  urls: { api: 'https://api.example.org', media: 'https://media.example.org', modernThumbnailsId: 0 },
}));
vi.mock('@/js/config', () => ({ default: config }));

// the content is shown once DOMPurify is loaded (sanitizer.ts)
// the modules of the texts: a stub for `stats`, none for the others
vi.mock('@/js/markdown-modules', () => ({
  moduleOf: (name: string) =>
    name === 'stats'
      ? {
          component: { props: ['count'], render: () => h('p', { class: 'stats-module' }, 'stats') },
          props: (options: Record<string, string>, documentId?: number) => ({
            count: Number(options.count),
            documentId,
          }),
        }
      : undefined,
}));

const rendered = async () => {
  await loadSanitizer();
  await flushPromises();
};

const mountMarkdown = async (content: string, marks?: ReturnType<typeof ref<LinkMarks>>) => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: { render: () => h('div') } },
      { path: '/routes/:id/:lang?/:title?', name: 'route', component: { render: () => h('div') } },
      { path: '/moderation/:tab?', name: 'moderation', component: { render: () => h('div') } },
    ],
  });
  await router.push('/');
  const imageViewer = { push: vi.fn(), show: vi.fn() };

  const wrapper = mount(Markdown, {
    props: { content },
    global: {
      plugins: [router],
      config: {
        globalProperties: {
          $imageViewer: imageViewer,
          $language: { current: 'fr' },
          $gettext: (text: string, params: Record<string, string> = {}) =>
            text.replace(/%\{(\w+)\}/g, (_, name: string) => params[name] ?? ''),
          $dateUtils: { toLocalizedString: (date: string) => `date:${date}` },
        } as never,
      },
      provide: marks ? { [LINK_MARKS_KEY as symbol]: marks } : {},
    },
  });
  await rendered();
  return { wrapper, router, imageViewer };
};

describe('Markdown', () => {
  it('previews the documents of its links', async () => {
    const preview = vi.spyOn(linkPreviewLoader, 'addLinkPreview');
    const link = (attributes: string) => `<a c2c:role="internal-link" c2c:document-type="routes" ${attributes}>a</a>`;
    await mountMarkdown(
      `<p>${link('c2c:document-id="12"')} ${link('c2c:document-id="13" c2c:lang="it" c2c:slug="x" c2c:anchor="top"')}</p>`
    );
    expect(preview.mock.calls.map(([, target]) => target)).toEqual([
      { documentType: 'route', id: 12, lang: 'fr', path: '/routes/12' },
      { documentType: 'route', id: 13, lang: 'it', path: '/routes/13/it/x#top' },
    ]);
    preview.mockRestore();
  });

  it('shows the credit of the videos the API knows', async () => {
    const getVideos = vi.spyOn(c2c, 'getVideos').mockReturnValue({
      then: (callback: (response: unknown) => void) =>
        callback({
          data: {
            videos: [
              {
                provider: 'vimeo',
                video_id: '76979871',
                status: 'ok',
                title: 'The New Vimeo Player',
                author_name: 'Vimeo Staff',
                author_url: 'https://vimeo.com/staff',
                duration: 62,
              },
            ],
          },
        }),
    } as never);
    const { wrapper } = await mountMarkdown(
      '<p><a href="https://vimeo.com/76979871" c2c:role="video" c2c:provider="vimeo" c2c:video-id="76979871" ' +
        'c2c:form="embed">https://vimeo.com/76979871</a></p>'
    );
    expect(getVideos).toHaveBeenCalledWith(['vimeo:76979871']);
    expect(wrapper.find('p').text()).toBe('The New Vimeo Player ▶ 1:02 Vimeo Staff · Vimeo');
    getVideos.mockRestore();
  });

  it('shows an old player as the link of its video, with a play button: the player only on a click', async () => {
    vi.spyOn(c2c, 'getVideos').mockReturnValue({ then: () => undefined } as never);
    const { wrapper } = await mountMarkdown(
      '<div c2c:role="video"><iframe src="//www.youtube.com/embed/dQw4w9WgXcQ"></iframe></div>'
    );
    expect(wrapper.find('iframe').exists()).toBe(false);
    expect(wrapper.find('a[c2c\\:role=video]').attributes('href')).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');

    await wrapper.find('button.video-play').trigger('click');
    expect(wrapper.find('iframe').attributes('src')).toBe(
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1'
    );
    expect(wrapper.find('iframe').attributes('title')).toBe(
      'Video player: https://www.youtube.com/watch?v=dQw4w9WgXcQ'
    );
  });

  it('plays an old player written without c2c:role (raw HTML of a text)', async () => {
    vi.spyOn(c2c, 'getVideos').mockReturnValue({ then: () => undefined } as never);
    const { wrapper } = await mountMarkdown('<p><iframe src="https://player.vimeo.com/video/1"></iframe></p>');
    expect(wrapper.find('iframe').exists()).toBe(false);
    expect(wrapper.find('a[c2c\\:role=video]').attributes('href')).toBe('https://vimeo.com/1');
    expect(wrapper.find('button.video-play').exists()).toBe(true);
  });

  it('tags the links to a copy of the Wayback Machine', async () => {
    const { wrapper } = await mountMarkdown(
      '<p><a href="https://web.archive.org/web/20160423083526/http://old.example/topo">topo</a></p>'
    );
    const tag = wrapper.find('.archive-tag');

    expect(tag.text()).toBe('archive 2016');
    expect(tag.attributes('title')).toBe(
      'Archived copy of date:2016-04-23 (Wayback Machine) of http://old.example/topo'
    );
    expect(wrapper.find('a').attributes('title')).toBe(tag.attributes('title'));
  });

  it('marks the links that need a look for a moderator, also when the marks come later', async () => {
    const marks = ref<LinkMarks>(new Map());
    const { wrapper, router } = await mountMarkdown(
      '<p><a href="http://dead.example/a">dead</a> <a href="https://ok.example/">ok</a></p>',
      marks
    );
    expect(wrapper.findAll('a.link-mark')).toHaveLength(0);

    marks.value = new Map([
      [
        'http://dead.example/a',
        {
          url: 'http://dead.example/a',
          mark: 'broken',
          status: 'dead',
          langs: ['fr'],
          fields: [],
        },
      ],
    ]);
    await nextTick();
    const tag = wrapper.find('a.link-mark');
    expect(tag.text()).toBe('Broken link');
    expect(tag.attributes('href')).toBe('/moderation/broken-links?kind=external&q=http://dead.example/a');

    await tag.trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.query).toEqual({ kind: 'external', q: 'http://dead.example/a' });

    // the text again (another language): marked again
    await wrapper.setProps({ content: '<a href="http://dead.example/a">mort</a>' });
    await rendered();
    expect(wrapper.findAll('a.link-mark')).toHaveLength(1);
  });

  it('links the documents through the router', async () => {
    const { wrapper, router } = await mountMarkdown(
      '<a c2c:role="internal-link" c2c:document-type="routes" c2c:document-id="12" c2c:lang="fr" c2c:slug="arete">Arête</a>'
    );
    const link = wrapper.find('a');

    expect(link.attributes('href')).toBe('/routes/12/fr/arete');
    await link.trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.fullPath).toBe('/routes/12/fr/arete');
  });

  it('leaves a link of an unknown type without a page, and builds the next ones', async () => {
    const { wrapper } = await mountMarkdown(
      '<a c2c:role="internal-link" c2c:document-type="parkings" c2c:document-id="7">Parking</a> ' +
        '<a c2c:role="internal-link" c2c:document-type="routes" c2c:document-id="12">Route</a>'
    );
    const links = wrapper.findAll('a');

    expect(links[0]!.attributes('href')).toBeUndefined();
    expect(links[1]!.attributes('href')).toBe('/routes/12');
  });

  it('shows the emojis from their folder only', async () => {
    const { wrapper } = await mountMarkdown(
      '<img c2c:role="emoji" c2c:emoji-db="emojione" c2c:svg-name="1f604">' +
        '<img c2c:role="emoji" c2c:emoji-db="emojione" c2c:svg-name="../../evil">' +
        '<img c2c:role="emoji" c2c:emoji-db="emojione" c2c:svg-name="../../evil" src="https://evil.example/a.svg">'
    );
    const emojis = wrapper.findAll('img');

    expect(emojis[0]!.attributes('src')).toBe('https://cdn.jsdelivr.net/emojione/assets/svg/1f604.svg');
    expect(emojis[1]!.attributes('src')).toBeUndefined();
    expect(emojis[2]!.attributes('src')).toBeUndefined();
  });

  it('gives the embedded images to the image viewer, and opens it on click', async () => {
    const { wrapper, imageViewer } = await mountMarkdown(
      '<figure c2c:role="embedded-figure"><img c2c:role="embedded-image" c2c:document-id="34" c2c:url-proxy="/images/proxy/34" c2c:size="MI" /></figure>'
    );
    const image = { document_id: 34, locales: [{ title: '...' }], available_langs: ['fr'], type: 'i' };

    expect(imageViewer.push).toHaveBeenCalledWith(image);
    expect(wrapper.find('figure').attributes('c2c:size')).toBe('MI');
    await wrapper.find('figure picture img').trigger('click');
    expect(imageViewer.show).toHaveBeenCalledWith(image);
  });

  it('gives the viewer the file name of an embedded image from its media url, so its BI comes from there too', async () => {
    const { imageViewer } = await mountMarkdown(
      '<figure c2c:role="embedded-figure"><img c2c:role="embedded-image" c2c:document-id="34" c2c:url-proxy="/images/proxy/34?size=MI" c2c:url="https://media.example.org/1588000000_34MI.jpg" c2c:size="MI" c2c:width="3000" c2c:height="2000" /></figure>'
    );
    expect(imageViewer.push).toHaveBeenCalledWith(
      expect.objectContaining({ document_id: 34, filename: '1588000000_34.jpg', width: 3000, height: 2000 })
    );
  });

  it('offers the AVIF thumbnail of the recent embedded images, and no WebP', async () => {
    config.urls.modernThumbnailsId = 30;
    const embed = (id: number): string =>
      `<figure c2c:role="embedded-figure"><img c2c:role="embedded-image" c2c:document-id="${id}" c2c:url-proxy="/images/proxy/${id}?size=MI" c2c:size="MI" /></figure>`;
    try {
      const recent = (await mountMarkdown(embed(34))).wrapper.findAll('figure picture source');
      expect(recent.map((source) => source.attributes('type'))).toEqual(['image/avif']);
      expect(recent[0].attributes('srcset')).toBe(`${config.urls.api}/images/proxy/34?size=MI&extension=avif`);
      // older than modernThumbnailsId: no AVIF yet
      expect((await mountMarkdown(embed(12))).wrapper.findAll('figure picture source')).toHaveLength(0);
    } finally {
      config.urls.modernThumbnailsId = 0;
    }
  });

  it('shows the basic thumbnail of an embedded image when its AVIF one fails', async () => {
    config.urls.modernThumbnailsId = 30;
    try {
      const { wrapper } = await mountMarkdown(
        '<figure c2c:role="embedded-figure"><img c2c:role="embedded-image" c2c:document-id="34" c2c:url-proxy="/images/proxy/34?size=MI" c2c:size="MI" /></figure>'
      );
      const img = wrapper.find('figure picture img').element as HTMLImageElement;
      img.dispatchEvent(new Event('error'));

      expect(wrapper.find('figure picture source').attributes('srcset')).toBe(
        `${config.urls.api}/images/proxy/34?size=MI`
      );
    } finally {
      config.urls.modernThumbnailsId = 0;
    }
  });

  it('keeps the space of an embedded image while it loads, from the size of its original', async () => {
    const image = (size: string, width?: number, height?: number) =>
      `<figure c2c:role="embedded-figure"><img c2c:role="embedded-image" c2c:document-id="34" c2c:url-proxy="/images/proxy/34" c2c:size="${size}"` +
      (width ? ` c2c:width="${width}" c2c:height="${height}"` : '') +
      ' /></figure>';
    const { wrapper } = await mountMarkdown(
      [
        image('BI', 4000, 3000),
        image('MI', 4000, 3000),
        image('MI', 3000, 4000),
        image('SI', 4000, 3000),
        image('', 800, 600),
        image('MI'),
      ].join('')
    );
    const imgs = wrapper.findAll('img').map((img) => img.element as HTMLImageElement);

    // BI: the thumbnail's size, the CSS keeps the ratio
    expect([imgs[0].width, imgs[0].height]).toEqual([1500, 1125]);
    // MI: bounded by min(400px, 25vw) on its longer side
    expect([imgs[1].width, imgs[1].height]).toEqual([400, 300]);
    // the browsers, and jsdom, drop the min() argument repeated with the same unit
    expect(imgs[1].style.width).toBe('min(400px, 25vw)');
    expect(imgs[1].style.aspectRatio).toBe('400 / 300');
    expect(imgs[2].style.height).toBe('min(400px, 25vw)');
    expect(imgs[2].style.width).toBe('auto');
    // SI: cropped square; no size: the original
    expect([imgs[3].width, imgs[3].height]).toEqual([200, 200]);
    expect([imgs[4].width, imgs[4].height]).toEqual([800, 600]);
    expect(imgs.slice(0, 5).every((img) => !img.classList.contains('is-loading'))).toBe(true);
    // unknown size (an older API): the placeholder size as before
    expect(imgs[5].classList.contains('is-loading')).toBe(true);
    expect(imgs[5].getAttribute('width')).toBe(null);
  });

  it('keeps the placeholder size for invalid sizes, which raw HTML may give', async () => {
    const image = (width: string, height: string) =>
      `<figure c2c:role="embedded-figure"><img c2c:role="embedded-image" c2c:document-id="34" c2c:url-proxy="/images/proxy/34" c2c:size="MI" c2c:width="${width}" c2c:height="${height}" /></figure>`;
    const { wrapper } = await mountMarkdown(
      [image('Infinity', '300'), image('-4', '3'), image('4.5', '3'), image('x', '3'), image('1', '5000')].join('')
    );

    for (const img of wrapper.findAll('img')) {
      expect(img.classes()).toContain('is-loading');
      expect(img.attributes('width')).toBeUndefined();
    }
  });

  it('styles the notes, sanitizes the content, and follows its changes', async () => {
    const { wrapper } = await mountMarkdown('<div c2c:role="info">Note</div><script>alert(1)</script>');

    expect(wrapper.find('div[c2c\\:role=info]').classes()).toEqual(['notification', 'is-info']);
    expect(wrapper.find('script').exists()).toBe(false);

    await wrapper.setProps({ content: '<p>Other</p>' });
    await rendered();
    expect(wrapper.text()).toBe('Other');
  });

  it('shows the last content when it changes while the first one is sanitized', async () => {
    const { wrapper } = await mountMarkdown('<p>First</p>');
    await wrapper.setProps({ content: '<p>Second</p>' });
    await wrapper.setProps({ content: '<p>Third</p>' });
    await rendered();
    expect(wrapper.text()).toBe('Third');
  });

  it('mounts the modules of the text in their place, and shows nothing for an unknown one', async () => {
    const { wrapper } = await mountMarkdown(
      '<p>Before</p><div c2c:role="module" c2c:module="stats" c2c:options="count=4"></div>' +
        '<div c2c:role="module" c2c:module="unknown"></div><p>After</p>'
    );
    await flushPromises();

    const slots = wrapper.find('.markdown-content').element.querySelectorAll('div[c2c\\:role=module]');
    expect(slots).toHaveLength(2);
    expect(slots[0].querySelector('.stats-module')).not.toBeNull();
    expect(slots[1].children).toHaveLength(0);
  });

  it('lays out the cards and the tabs', async () => {
    const { wrapper } = await mountMarkdown(
      '<div c2c:role="cards"><p><a href="https://forum.camptocamp.org/t/1">Challenge</a> — soon<br>Plain</p></div>' +
        '<div c2c:role="tabs"><div c2c:label="One" c2c:role="tab"><p>A</p></div>' +
        '<div c2c:label="Two" c2c:role="tab"><p>B</p></div></div>'
    );

    expect(wrapper.findAll('.markdown-card')).toHaveLength(2);
    expect(wrapper.find('.markdown-card').classes()).toContain('is-forum');
    const tabs = wrapper.findAll('button[role=tab]');
    expect(tabs.map((tab) => tab.text())).toEqual(['One', 'Two']);
    await tabs[1].trigger('click');
    expect(wrapper.findAll('[role=tabpanel]').map((panel) => panel.attributes('hidden') !== undefined)).toEqual([
      true,
      false,
    ]);
  });
});
