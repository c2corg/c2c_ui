import { mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import RecentOutingsBox from './RecentOutingsBox.vue';

import InputCheckbox from '@/components/generics/inputs/InputCheckbox.vue';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRoute: () => ({ query: {}, params: {}, name: 'route' }),
}));

const KEY = 'recent-outings-conditions';

const outing = (document_id: number, conditions?: string | null) => ({
  type: 'o',
  document_id,
  quality: 'fine',
  locales: [{ lang: 'fr', title: `outing ${document_id}`, conditions }],
});

const route = (outings: object[]) => ({
  type: 'r',
  document_id: 1,
  associations: { recent_outings: { documents: outings, total: outings.length } },
});

// the documents of the tests have only the fields the box reads
const mountBox = (document: object) =>
  mount(RecentOutingsBox, {
    props: { document: document as C2cDocument },
    global: {
      components: { InputCheckbox },
      directives: { translate: {} },
      stubs: {
        PrettyOutingLink: true,
        DocumentLink: { template: '<a class="document-link"><slot /></a>' },
        AddLink: true,
        RouterLink: true,
      },
      config: {
        globalProperties: {
          $gettext: (text: string) => text,
          $filters: { uppercaseFirstLetter: (text: string) => text.charAt(0).toUpperCase() + text.slice(1) },
          $documentUtils: { getDocumentType: (type: string) => ({ r: 'route', w: 'waypoint', a: 'article' })[type] },
        } as never,
      },
    },
  });

describe('RecentOutingsBox', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('has an unchecked conditions checkbox by default, and no conditions', () => {
    const wrapper = mountBox(route([outing(2, 'Powder')]));

    const checkbox = wrapper.find<HTMLInputElement>('.conditions-checkbox input');
    expect(checkbox.exists()).toBe(true);
    expect(checkbox.element.checked).toBe(false);
    expect(wrapper.text()).toContain('Conditions');
    expect(wrapper.find('.outing-conditions').exists()).toBe(false);
  });

  it('shows the conditions of each outing once checked, and keeps the choice', async () => {
    const wrapper = mountBox(route([outing(2, '**Powder** on the top'), outing(3, null), outing(4, '')]));

    await wrapper.find('.conditions-checkbox input').setValue(true);

    const blocks = wrapper.findAll('.outing-conditions');
    expect(blocks).toHaveLength(3);
    expect(blocks[0].html()).toContain('<strong>Powder</strong> on the top');
    expect(blocks[1].classes()).toContain('is-empty');
    expect(blocks[1].text()).toBe('(no conditions given)');
    expect(blocks[2].classes()).toContain('is-empty');
    expect(localStorage.getItem(KEY)).toBe('true');

    await wrapper.find('.conditions-checkbox input').setValue(false);
    expect(wrapper.find('.outing-conditions').exists()).toBe(false);
    expect(localStorage.getItem(KEY)).toBe('false');
  });

  it('reads the choice from the device', () => {
    localStorage.setItem(KEY, 'true');
    const wrapper = mountBox(route([outing(2, 'Powder')]));

    expect(wrapper.find<HTMLInputElement>('.conditions-checkbox input').element.checked).toBe(true);
    expect(wrapper.find('.outing-conditions').text()).toBe('Powder');
  });

  it('unfolds the conditions on a click, with a link to the outing when truncated by the API', async () => {
    localStorage.setItem(KEY, 'true');
    const wrapper = mountBox(route([outing(2, 'Long text cut by the API…'), outing(3, 'Short text')]));
    const [truncated, short] = wrapper.findAll('.outing-conditions');

    expect(truncated.classes()).not.toContain('is-unfolded');
    expect(truncated.find('.outing-conditions-more').exists()).toBe(false);
    // the "…" of the API is the link
    expect(truncated.text()).toBe('Long text cut by the API');

    await truncated.trigger('click');
    expect(truncated.classes()).toContain('is-unfolded');
    expect(truncated.find('.outing-conditions-more').text()).toBe('…');

    await short.trigger('click');
    expect(short.classes()).toContain('is-unfolded');
    expect(short.find('.outing-conditions-more').exists()).toBe(false);

    await truncated.trigger('click');
    expect(truncated.classes()).not.toContain('is-unfolded');

    // from the keyboard too
    expect(truncated.attributes('aria-expanded')).toBe('false');
    await truncated.trigger('keydown', { key: 'Enter' });
    expect(truncated.classes()).toContain('is-unfolded');
    expect(truncated.attributes('aria-expanded')).toBe('true');
    await truncated.trigger('keydown', { key: ' ' });
    expect(truncated.classes()).not.toContain('is-unfolded');
  });

  it('has no conditions checkbox for the outings of other documents', () => {
    localStorage.setItem(KEY, 'true');
    const wrapper = mountBox({ type: 'a', document_id: 1, associations: { outings: [outing(2, 'Powder')] } });

    expect(wrapper.find('.conditions-checkbox').exists()).toBe(false);
    expect(wrapper.find('.outing-conditions').exists()).toBe(false);
  });
});
