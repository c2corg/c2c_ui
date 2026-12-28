import { flushPromises, shallowMount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';

import RouteView from './RouteView.vue';
import AvalancheBox from './utils/boxes/AvalancheBox.vue';
import RecentOutingsBox from './utils/boxes/RecentOutingsBox.vue';
import TransportsBox from './utils/boxes/TransportsBox.vue';
import LabelValue from './utils/field-viewers/LabelValue.vue';

import { ApiData } from '@/js/apis/BaseApi';
import { fakeNgettext } from '@/js/gettext-test-utils';

const route = {
  document_id: 12,
  type: 'r',
  quality: 'fine',
  activities: ['hiking'],
  cooked: { lang: 'fr', title: 'Mont Blanc' },
  locales: [{ lang: 'fr', title: 'Mont Blanc' }],
  associations: { waypoints: [], routes: [], images: [], articles: [], books: [], recent_outings: [], xreports: [] },
  areas: [],
  available_langs: ['fr'],
  geometry: null,
};

const Empty = { render: () => null };

const getRoutes = vi.hoisted(() => vi.fn());
vi.mock('@/js/apis/partner-outings-service', () => ({ default: { getRoutes } }));

// the text of its author under "External resources", when a test gives some
let externalResources: string | undefined;

vi.mock('@/js/apis/c2c', () => ({
  default: new Proxy(
    {},
    {
      get: () => ({
        getCooked: (id: number) => {
          const data = { ...structuredClone(route), document_id: Number(id) };
          Object.assign(data.cooked, externalResources ? { external_resources: externalResources } : {});
          return new ApiData(Promise.resolve({ data } as never));
        },
      }),
    }
  ),
}));

const mountAt = async (path: string, props = {}, isMobile = false) => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/routes/print', name: 'routes-print', component: Empty },
      { path: '/routes/:id(\\d+)/:lang?/:title?', name: 'route', component: Empty },
    ],
  });
  await router.push(path);
  const wrapper = shallowMount(RouteView, {
    props,
    global: {
      plugins: [router],
      stubs: {
        LoadingNotification: true,
        FieldView: true,
        LabelValue: false,
        EditLink: true,
        RouterLink: true,
        MarkdownSection: false,
        AccordionItem: { template: '<div><slot name="title" /><slot name="content" /></div>' },
      },
      config: {
        globalProperties: {
          $gettext: (s: string) => s,
          $ngettext: fakeNgettext,
          $screen: reactive({ isMobile }),
          $filters: { uppercaseFirstLetter: (s: string) => s },
          $language: { current: 'fr', getIsoLanguageTerritory: (lang: string) => lang },
          $user: { isLogged: false, isModerator: false },
          $imageViewer: { clear: vi.fn() },
          $documentUtils: {
            getDocumentTitle: () => 'Mont Blanc',
            getLocaleSmart: (doc: { cooked: object }) => doc.cooked,
            hasRating: () => false,
          },
        } as never,
      },
      directives: { translate: {} },
    },
  });
  await flushPromises();
  expect(wrapper.find('.columns').exists()).toBe(true);
  return wrapper;
};

const topo = (id: string, title: string, url: string) => ({ id, title, url, credit: { site: 'Skitour' } });

describe('RouteView', () => {
  beforeEach(() => {
    externalResources = undefined;
    getRoutes.mockReset().mockResolvedValue({ total: 0, items: [] });
  });

  it('shows the public transport box on screen, but does not print it', async () => {
    const box = (await mountAt('/routes/12/fr')).findComponent(TransportsBox);

    expect(box.exists()).toBe(true);
    expect(box.classes()).toContain('no-print');
  });

  it('shows the avalanche risk above the last outings on a phone', async () => {
    const wrapper = await mountAt('/routes/12/fr', {}, true);
    const risk = wrapper.findComponent(AvalancheBox).element;
    const outings = wrapper.findComponent(RecentOutingsBox).element;

    expect(risk.compareDocumentPosition(outings) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('sums up the avalanche risk under the map on a phone, and leads to it', async () => {
    const wrapper = await mountAt('/routes/12/fr', {}, true);
    expect(wrapper.find('.avalanche-summary').exists()).toBe(false);

    const box = wrapper.findComponent(AvalancheBox);
    box.vm.$emit('summary', { level: 3, regions: 'Mont-Blanc' });
    await flushPromises();
    const summary = wrapper.find('.avalanche-summary');
    expect(summary.text()).toContain('3/5');
    expect(summary.text()).toContain('Mont-Blanc');

    const scrollIntoView = vi.fn();
    (box.element as HTMLElement).scrollIntoView = scrollIntoView;
    await summary.trigger('click');
    expect(scrollIntoView).toHaveBeenCalledOnce();

    // the next route has its own danger
    await wrapper.vm.$router.push('/routes/13/fr');
    await flushPromises();
    expect(wrapper.find('.avalanche-summary').exists()).toBe(false);
  });

  it('forgets the avalanche risk with the box that told it, on a wide screen', async () => {
    const wrapper = await mountAt('/routes/12/fr', {}, true);
    wrapper.findComponent(AvalancheBox).vm.$emit('summary', { level: 3, regions: 'Mont-Blanc' });
    await flushPromises();
    expect(wrapper.find('.avalanche-summary').exists()).toBe(true);

    // the box of the phone layout, back, has not found its regions yet
    const screen = wrapper.vm.$screen as { isMobile: boolean };
    screen.isMobile = false;
    await flushPromises();
    screen.isMobile = true;
    await flushPromises();
    expect(wrapper.find('.avalanche-summary').exists()).toBe(false);
  });

  it('has no public transport box in the printing view', async () => {
    const wrapper = await mountAt('/routes/print', { draft: structuredClone(route) });

    expect(wrapper.findComponent(TransportsBox).exists()).toBe(false);
  });

  it.each([
    [['1'], '1 day'],
    [['1', '2'], '1, 2 days'],
    [['10+'], '10+ days'],
  ])('gives the durations %j as %s', async (durations, text) => {
    const wrapper = await mountAt('/routes/print', { draft: { ...structuredClone(route), durations } });
    const field = wrapper.findAllComponents(LabelValue).find((label) => label.props('label') === 'durations');

    expect(field?.text()).toBe(`durations ${text}`);
  });

  describe('similar topos of other sites', () => {
    const topos = {
      total: 2,
      items: [
        topo('skitour:11', 'Versant Sud', 'https://skitour.fr/topos/11'),
        topo('gulliver:2', 'Parete nord', 'https://www.gulliver.it/itinerari/parete-nord/'),
      ],
    };

    it('announces a single one in the singular', async () => {
      getRoutes.mockResolvedValue({ total: 1, items: [topos.items[0]] });
      const wrapper = await mountAt('/routes/12/fr');

      expect(wrapper.find('[data-test="similar-topos"]').text()).toContain('Similar route spotted on the web:');
    });

    it('lists them under the external resources, each linking to its page in a new tab', async () => {
      getRoutes.mockResolvedValue(topos);
      externalResources = '<p>A book</p>';
      const wrapper = await mountAt('/routes/12/fr');

      expect(getRoutes).toHaveBeenCalledWith({ r: 12, limit: 300 }, expect.any(AbortSignal));
      const block = wrapper.find('[data-test="similar-topos"]');
      expect(block.text()).toContain('Similar routes spotted on the web:');
      expect(block.findAll('a').map((link) => [link.text(), link.attributes()])).toMatchObject([
        ['Versant Sud', { href: 'https://skitour.fr/topos/11', target: '_blank', rel: 'noopener external' }],
        ['Parete nord', { href: 'https://www.gulliver.it/itinerari/parete-nord/' }],
      ]);
      const section = wrapper.find('.markdown-section:has([data-test="similar-topos"])');
      expect(section.text()).toContain('external_resources');
      expect(section.classes()).not.toContain('no-print');
    });

    it('shows the section for them when the author wrote nothing, not printed then', async () => {
      getRoutes.mockResolvedValue(topos);
      const wrapper = await mountAt('/routes/12/fr');

      const section = wrapper.find('.markdown-section:has([data-test="similar-topos"])');
      expect(section.text()).toContain('external_resources');
      expect(section.classes()).toContain('no-print');
    });

    it.each([
      ['none match', () => getRoutes.mockResolvedValue({ total: 0, items: [] })],
      ['the API fails', () => getRoutes.mockRejectedValue(new Error('404'))],
    ])('adds nothing when %s', async (_, answer) => {
      answer();
      const wrapper = await mountAt('/routes/12/fr');

      expect(wrapper.find('[data-test="similar-topos"]').exists()).toBe(false);
      expect(wrapper.text()).not.toContain('external_resources');
    });

    it('does not ask for them in the printing view', async () => {
      getRoutes.mockResolvedValue(topos);
      const wrapper = await mountAt('/routes/print', { draft: structuredClone(route) });

      expect(getRoutes).not.toHaveBeenCalled();
      expect(wrapper.find('[data-test="similar-topos"]').exists()).toBe(false);
    });
  });
});
