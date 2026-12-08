import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';

import DocumentField from './DocumentField.vue';

import dateUtils from '@/js/vue-plugins/date-utils';

const fieldText = (
  field: { name: string; prefix?: string; unit?: string },
  document: Record<string, unknown>,
  props: { divisor?: number; unit?: string } = {}
) =>
  mount(DocumentField, {
    props: { document, field: field as never, ...props },
    global: { config: { globalProperties: { $language: { current: 'fr' } } as never } },
  }).element.textContent;

describe('DocumentField', () => {
  it('shows a prefix right before the value', () => {
    expect(fieldText({ name: 'fnumber', prefix: 'f/' }, { fnumber: 2.8 })).toBe('f/2.8');
  });

  it('shows a unit after the value and a single non-breaking space', () => {
    expect(fieldText({ name: 'focal_length', unit: 'mm' }, { focal_length: 25 })).toBe('25 mm');
  });

  it('shows a value without prefix nor unit alone', () => {
    expect(fieldText({ name: 'camera_name' }, { camera_name: 'TG-7' })).toBe('TG-7');
  });

  it('shows a length in metres under 1 km, with a decimal under 10 km, in whole km above', () => {
    const field = { name: 'route_length' };
    const km = { divisor: 1000, unit: 'km' };

    expect(fieldText(field, { route_length: 560 }, km)).toBe('560\u00a0m');
    expect(fieldText(field, { route_length: 4520 }, km)).toBe('4,5\u00a0km');
    expect(fieldText(field, { route_length: 12300 }, km)).toBe('12\u00a0km');
  });

  it('rounds other divided values', () => {
    expect(fieldText({ name: 'file_size' }, { file_size: 3000 }, { divisor: 1024, unit: 'ko' })).toBe('3\u00a0ko');
  });

  it.each([
    ['https://example.org/a', 'https://example.org/a'],
    ['  HTTP://example.org', 'HTTP://example.org'],
    ['www.example.org/page', 'https://www.example.org/page'],
    ['example.org', 'https://example.org'],
  ])('links the url %j to %j', (url, href) => {
    const wrapper = mount(DocumentField, {
      props: { document: { url }, field: { name: 'url', type: 'url' } as never },
    });
    expect(wrapper.find('a').attributes('href')).toBe(href);
  });

  it('credits the link only when the API knows it fine', () => {
    const field = { name: 'url', type: 'url' } as never;
    const rel = (document: Record<string, unknown>) =>
      mount(DocumentField, { props: { document, field } }).find('a').attributes('rel');
    expect(rel({ url: 'https://refuge.example/' })).toBe('nofollow ugc');
    expect(rel({ url: 'https://refuge.example/', url_credited: false })).toBe('nofollow ugc');
    expect(rel({ url: 'https://refuge.example/', url_credited: true })).toBeUndefined();
  });

  it.each(['javascript:alert(1)', 'data:text/html,x', 'someone@example.org', 'in renovation', '[a](https://x.org)'])(
    'shows %j as text, without link',
    (url) => {
      const wrapper = mount(DocumentField, {
        props: { document: { url }, field: { name: 'url', type: 'url' } as never },
      });
      expect(wrapper.find('a').exists()).toBe(false);
      expect(wrapper.text()).toBe(url);
    }
  );

  it('shows the time of an image shot abroad in the time zone of its place, with the offset', async () => {
    vi.stubEnv('TZ', 'Europe/Paris');
    const wrapper = mount(DocumentField, {
      props: {
        // in Quebec
        document: {
          date_time: '2026-03-11T13:00:00+00:00',
          geometry: { geom: JSON.stringify({ type: 'Point', coordinates: [-8015003, 5860000] }) },
        },
        field: { name: 'date_time', type: 'date_time' } as never,
      },
      global: {
        plugins: [dateUtils],
        config: { globalProperties: { $language: { current: 'fr' } } as never },
      },
    });
    // local time while the time zone is looked up
    expect(wrapper.text()).toBe('11 mars 2026 14:00');
    await vi.waitFor(async () => {
      await flushPromises();
      expect(wrapper.text()).toBe('11 mars 2026 09:00 UTC−4');
    });
    vi.unstubAllEnvs();
  });

  it('marks the address for a moderator when it needs a look', async () => {
    const { RouterLinkStub } = await import('@vue/test-utils');
    const { LINK_MARKS_KEY } = await import('@/js/link-marks');
    const { ref } = await import('vue');
    const marks = ref(
      new Map([
        [
          'https://www.refuge.example/',
          {
            url: 'https://www.refuge.example/',
            mark: 'moved' as const,
            status: 'moved',
            final_url: 'https://refuge.example/',
            langs: [],
            fields: ['url'],
          },
        ],
      ])
    );
    const field = { name: 'url', type: 'url' } as never;
    const mountField = (url: string) =>
      mount(DocumentField, {
        props: { document: { url }, field },
        global: {
          stubs: { RouterLink: RouterLinkStub },
          config: { globalProperties: { $gettext: (text: string) => text } as never },
          provide: { [LINK_MARKS_KEY as symbol]: marks },
        },
      });

    // a bare domain: the address the API stores
    const tag = mountField('www.refuge.example/').findComponent(RouterLinkStub);
    expect(tag.text()).toBe('Link moved');
    expect(tag.props('to')).toEqual({
      name: 'moderation',
      params: { tab: 'broken-links' },
      query: { kind: 'external', q: 'https://www.refuge.example/' },
    });
    expect(tag.classes()).toContain('is-info');
    expect(mountField('https://other.example/').findComponent(RouterLinkStub).exists()).toBe(false);
  });
});
