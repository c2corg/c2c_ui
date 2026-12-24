import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

const loadPreview = vi.fn();
vi.mock('@/js/document-preview', () => ({ loadPreview: (...args: unknown[]) => loadPreview(...args) }));

const { default: DocumentPreviewCard } = await import('./DocumentPreviewCard.vue');
const { stripMarkdown, uppercaseFirstLetter } = await import('@/js/vue-plugins/filters');

async function show(documentType: string, document: object | null, hasDescription = false) {
  loadPreview.mockResolvedValue(document);
  const card = window.document.createElement('div');
  card.innerHTML = '<div class="photo"></div><div class="body"><span class="title"><a>Grenoble</a></span></div>';
  window.document.body.append(card);
  const photo = card.querySelector<HTMLElement>('.photo')!;
  const body = card.querySelector<HTMLElement>('.body')!;
  const wrapper = mount(DocumentPreviewCard, {
    props: { photo, body, target: { documentType, id: 12, lang: 'fr' }, hasDescription },
    global: {
      stubs: {
        'document-rating': { template: '<i class="rating" />' },
        thumbnail: { props: ['img', 'size'], template: '<img class="thumb" :src="img.filename" />' },
        'icon-document': { props: ['documentType'], template: '<i class="doc-icon" />' },
        ...Object.fromEntries(
          ['icon-ratings', 'icon-height-diff-up', 'icon-activity', 'fa-icon'].map((n) => [n, true])
        ),
      },
      config: {
        globalProperties: {
          $gettext: (text: string) => text,
          $filters: { stripMarkdown, uppercaseFirstLetter },
          $dateUtils: { toLocalizedString: (date: string) => `date:${date}` },
          $documentUtils: { getSortedAreaList: () => 'Chartreuse' },
        } as never,
      },
    },
  });
  await flushPromises();
  return { wrapper, card, photo, body };
}

describe('DocumentPreviewCard', () => {
  afterEach(() => {
    window.document.body.innerHTML = '';
  });

  it('puts the photo of the document on top, its summary under the title the author wrote', async () => {
    const { photo, body } = await show('article', {
      document_id: 12,
      locales: [{ lang: 'fr', title: 'Grenoble : la mobilité douce', summary: 'Des **idées** de sorties' }],
      image: { document_id: 5, filename: 'grenoble.jpg' },
    });

    expect(loadPreview).toHaveBeenCalledWith({ documentType: 'article', id: 12, lang: 'fr' });
    expect(photo.querySelector('.thumb')?.getAttribute('src')).toBe('grenoble.jpg');
    // the title stays the link written
    expect(body.querySelector('.title')?.textContent).toBe('Grenoble');
    expect(body.textContent).not.toContain('la mobilité douce');
    expect(body.querySelector('.document-preview-card-summary')?.textContent).toBe('Des idées de sorties');
    // no type nor area for an article
    expect(body.querySelector('.document-preview-card-kind')).toBeNull();
  });

  it('shows where a route is and its facts, and the icon of its type without a photo', async () => {
    const { photo, body } = await show('route', {
      document_id: 12,
      locales: [{ lang: 'fr', title: 'Charmant Som', summary: null }],
      activities: ['hiking'],
      height_diff_up: 600,
      image: null,
    });

    expect(photo.querySelector('.doc-icon')).not.toBeNull();
    expect(body.querySelector('.document-preview-card-kind')?.textContent).toBe('Chartreuse');
    expect(body.querySelector('.document-preview-card-facts')?.textContent).toContain('600');
  });

  it('leaves the summary out when the author wrote a description', async () => {
    const { body } = await show(
      'article',
      { document_id: 12, locales: [{ lang: 'fr', title: 'Guide', summary: 'A summary' }], image: null },
      true
    );

    expect(body.querySelector('.document-preview-card-summary')).toBeNull();
  });

  it('keeps the card as written when the preview cannot be had', async () => {
    const { photo, body } = await show('article', null);

    expect(photo.querySelector('.doc-icon')).not.toBeNull();
    expect(body.textContent).toBe('Grenoble');
  });
});
