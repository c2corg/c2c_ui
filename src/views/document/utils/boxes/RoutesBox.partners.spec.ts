import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';

import RoutesBox from './RoutesBox.vue';

import service from '@/js/apis/partner-outings-service';
import { partnerRoute } from '@/views/portals/metaskirando/fixtures';

const config = vi.hoisted(() => ({ isBackendSelectable: true, urls: { api: 'http://api' } }));
vi.mock('@/js/config', () => ({ default: config }));

const isNormalView = ref(true);
vi.mock('@/js/composables/view-mode', () => ({ useViewMode: () => ({ isNormalView }) }));
vi.mock('vue-router', () => ({ useRoute: () => ({ params: { lang: 'en' } }) }));

const c2cRoute = (document_id: number, title: string) => ({
  document_id,
  type: 'r',
  activities: ['skitouring'],
  climbing_outdoor_type: null,
  locales: [{ lang: 'en', title }],
});
const waypoint = {
  document_id: 37371,
  type: 'w',
  waypoint_type: 'summit',
  associations: {
    all_routes: { documents: [c2cRoute(46393, 'South face'), c2cRoute(46394, 'North face')], total: 2 },
  },
};

let getRoutes: ReturnType<typeof vi.spyOn>;
const mounted: { unmount: () => void }[] = [];

const mountBox = async (document: object = waypoint, props: object = {}) => {
  const wrapper = mount(RoutesBox, {
    props: { document: document as never, ...props },
    global: {
      config: {
        globalProperties: {
          $gettext: (text: string, ...rest: unknown[]) =>
            text.replace(/%\{(\w+)\}/g, (_, name) =>
              String((rest.find((r) => typeof r === 'object') as never)?.[name])
            ),
          $ngettext: (text: string, plural: string, n: number, params: Record<string, string> = {}) =>
            (n === 1 ? text : plural).replace(/%\{(\w+)\}/g, (_, name) =>
              String(({ n, ...params } as Record<string, unknown>)[name])
            ),
          $language: { current: 'en' },
          $filters: { uppercaseFirstLetter: (text: string) => text },
          $documentUtils: { getDocumentTitle: (route: { locales: { title: string }[] }) => route.locales[0].title },
        } as never,
      },
      directives: { translate: {} },
      stubs: {
        RouterLink: RouterLinkStub,
        PrettyRouteLink: { props: ['route'], template: '<span class="c2c-route">{{ route.title }}</span>' },
        AccordionItem: { template: '<div><slot name="title" /><slot name="content" /></div>' },
        AddLink: true,
        IconActivity: true,
        Activities: true,
        FaIcon: true,
      },
    },
  });
  mounted.push(wrapper);
  await flushPromises();
  return wrapper;
};

describe('RoutesBox, the other sites', () => {
  beforeEach(() => {
    isNormalView.value = true;
    getRoutes = vi.spyOn(service, 'getRoutes').mockResolvedValue({ total: 0, items: [] });
  });
  afterEach(() => {
    mounted.splice(0).forEach((wrapper) => wrapper.unmount());
    vi.restoreAllMocks();
  });

  it('badges the route a partner route matches, and lists the others under them', async () => {
    getRoutes.mockResolvedValue({
      total: 3,
      items: [
        partnerRoute(),
        partnerRoute({ id: 'skitour:12', title: 'Couloir', match: null }),
        partnerRoute({
          id: 'skitour:13',
          title: 'Face Est',
          match: { document_id: 99, title: 'East face', score: 0.8, method: 'title' },
        }),
      ],
    });
    const wrapper = await mountBox();

    // one request, for the waypoint
    expect(getRoutes).toHaveBeenCalledTimes(1);
    expect(getRoutes.mock.calls[0][0]).toMatchObject({ w: 37371, pl: 'en' });

    const rows = wrapper.findAll('.c2c-route');
    expect(rows).toHaveLength(2);
    const badges = wrapper.findAll('[data-test="partner-route-badge"]');
    expect(badges).toHaveLength(1);
    expect(badges[0].attributes('href')).toBe('https://skitour.fr/topos/11');
    expect(badges[0].attributes('title')).toBe('4 outings of the last year on Skitour');
    expect(badges[0].element.parentElement?.textContent).toContain('South face');

    const others = wrapper.find('[data-test="other-sites-routes"]');
    expect(others.findAll('[data-test="partner-route-title"]').map((title) => title.text())).toEqual([
      'Couloir',
      'Face Est',
    ]);
    // 'Face Est' matches a route of another summit: a discreet icon links to it, its title in the tooltip
    expect(others.findAll('[data-test="partner-route-match"]')).toHaveLength(1);
    expect(others.findComponent(RouterLinkStub).props('to')).toEqual({ name: 'route', params: { id: 99 } });
    expect(others.find('[data-test="partner-route-match"]').attributes('title')).toBe(
      'Matches the route East face on camptocamp.org'
    );
  });

  it('shows ten of the other routes, the rest on request', async () => {
    getRoutes.mockResolvedValue({
      total: 12,
      items: Array.from({ length: 12 }, (_, i) =>
        partnerRoute({ id: `skitour:${i}`, title: `Route ${i}`, match: null })
      ),
    });
    const wrapper = await mountBox();
    const others = () => wrapper.find('[data-test="other-sites-routes"]');

    expect(others().findAll('[data-test="partner-route"]')).toHaveLength(10);
    expect(others().find('[data-test="other-sites-more"]').text()).toBe('Show 2 more routes');
    await others().find('[data-test="other-sites-more"]').trigger('click');
    expect(others().findAll('[data-test="partner-route"]')).toHaveLength(12);
    expect(others().find('[data-test="other-sites-more"]').text()).toBe('Show fewer');
  });

  it('hides the badges where the backend menu is not shown (prod), the unmatched routes stay under the routes', async () => {
    config.isBackendSelectable = false;
    getRoutes.mockResolvedValue({ total: 2, items: [partnerRoute(), partnerRoute({ id: 'skitour:12', match: null })] });
    const wrapper = await mountBox();
    config.isBackendSelectable = true;

    expect(getRoutes).toHaveBeenCalledTimes(1);
    expect(wrapper.find('[data-test="partner-route-badge"]').exists()).toBe(false);
    expect(wrapper.findAll('[data-test="other-sites-routes"] [data-test="partner-route"]')).toHaveLength(1);
  });

  it('is the box of before without partner routes, or when the API fails', async () => {
    let wrapper = await mountBox();
    expect(wrapper.find('[data-test="partner-route-badge"]').exists()).toBe(false);
    expect(wrapper.find('[data-test="other-sites-routes"]').exists()).toBe(false);

    getRoutes.mockRejectedValue(new Error('Network'));
    wrapper = await mountBox();
    expect(wrapper.findAll('.c2c-route')).toHaveLength(2);
    expect(wrapper.find('[data-test="other-sites-routes"]').exists()).toBe(false);
  });

  it('asks nothing for the routes of another document, or outside of the normal view', async () => {
    await mountBox({ ...waypoint, type: 'a', associations: { routes: [c2cRoute(1, 'Route')] } });
    isNormalView.value = false;
    await mountBox();
    expect(getRoutes).not.toHaveBeenCalled();
  });
});
