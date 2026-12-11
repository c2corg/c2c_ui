import { RouterLinkStub, shallowMount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import PartnerRouteLine from './PartnerRouteLine.vue';
import SourceBadge from './SourceBadge.vue';
import { partnerRoute } from './fixtures';

import type { PartnerRoute } from '@/js/apis/partner-outings-service';

const mountLine = (route: PartnerRoute, props: object = {}) =>
  shallowMount(PartnerRouteLine, {
    props: { route, ...props },
    global: {
      config: {
        globalProperties: {
          $gettext: (text: string, params?: Record<string, string>) =>
            text.replace(/%\{(\w+)\}/g, (_, name) => params?.[name] ?? ''),
        } as never,
      },
      stubs: { SourceBadge, Activities: true, FaIcon: true, RouterLink: RouterLinkStub },
    },
  });

const text = (wrapper: ReturnType<typeof mountLine>) => wrapper.text().replace(/\s+/g, ' ');

describe('PartnerRouteLine', () => {
  it('shows the height, the orientations and the ski rating as a c2c route line does, no outings nor date', () => {
    const wrapper = mountLine(
      partnerRoute({ height_diff_up: 900, orientations: ['N', 'NE'], ski_rating_min: '2.3', ski_rating_max: '3.1' })
    );
    expect(wrapper.find('a').attributes('href')).toBe('https://skitour.fr/topos/11');
    expect(wrapper.findComponent(SourceBadge).props('source')).toBe('skitour');
    expect(text(wrapper)).toBe('Versant Sud +900 m, N, NE, 2.3–3.1 Skitour');
    expect(wrapper.find('[title="height_diff_up"]').exists()).toBe(true);
    expect(wrapper.find('[title="orientations"]').exists()).toBe(true);
    expect(wrapper.find('[data-test="partner-route-rating"]').attributes('title')).toBe('ski_rating');
    expect(text(wrapper)).not.toMatch(/outing|2026/);
  });

  it('shows one rating when the lowest and the highest are the same, and the orientations only below three', () => {
    const wrapper = mountLine(
      partnerRoute({ orientations: ['N', 'NE', 'E'], ski_rating_min: '2.3', ski_rating_max: '2.3' })
    );
    expect(text(wrapper)).toBe('Versant Sud 2.3 Skitour');
  });

  it('shows no height, orientation nor rating when the API gives none', () => {
    const wrapper = mountLine(partnerRoute());
    expect(wrapper.find('[title="height_diff_up"]').exists()).toBe(false);
    expect(wrapper.find('[title="orientations"]').exists()).toBe(false);
    expect(wrapper.find('[data-test="partner-route-rating"]').exists()).toBe(false);
    expect(text(wrapper)).toBe('Versant Sud Skitour');
  });

  it('falls back on the site for a route without title, and has no link without url', () => {
    const wrapper = mountLine(partnerRoute({ title: null, url: null, match: null }));
    expect(wrapper.find('a').exists()).toBe(false);
    expect(wrapper.find('[data-test="partner-route-title"]').text()).toBe('Route on Skitour');
  });

  it('has a discreet link to the c2c route it matches, outside of the link of the line, none without match', () => {
    const wrapper = mountLine(partnerRoute());
    const match = wrapper.find('[data-test="partner-route-match"]');
    expect(wrapper.findComponent(RouterLinkStub).props('to')).toEqual({ name: 'route', params: { id: 46393 } });
    expect(match.attributes('title')).toBe('Matches the route Grand Arc, versant sud on camptocamp.org');
    expect(wrapper.find('a[href]').element.contains(match.element)).toBe(false);
    expect(
      mountLine(partnerRoute({ match: null }))
        .find('[data-test="partner-route-match"]')
        .exists()
    ).toBe(false);
  });
});
