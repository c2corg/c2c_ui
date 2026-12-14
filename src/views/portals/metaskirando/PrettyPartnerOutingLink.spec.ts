import { RouterLinkStub, shallowMount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import PrettyPartnerOutingLink from './PrettyPartnerOutingLink.vue';
import SourceBadge from './SourceBadge.vue';
import { c2cOuting, linkedOuting, partnerOuting } from './fixtures';

import type { PartnerOuting } from '@/js/apis/partner-outings-service';

const mountLink = (outing: PartnerOuting) =>
  shallowMount(PrettyPartnerOutingLink, {
    props: { outing },
    global: {
      config: { globalProperties: { $gettext: (text: string) => text } as never },
      stubs: { SourceBadge, Activities: true, MarkerGpsTrace: true, FaIcon: true, RouterLink: RouterLinkStub },
    },
  });

describe('PrettyPartnerOutingLink', () => {
  it('is the line of a c2c outing: date, title, activities, author, then the site', () => {
    const wrapper = mountLink(partnerOuting());
    const link = wrapper.find('a');
    expect(link.attributes('href')).toBe('https://gulliver.it/gita/1/');
    expect(link.attributes('target')).toBe('_blank');
    expect(link.attributes('rel')).toBe('noopener external');
    expect(link.attributes('title')).toBe('Open on Gulliver');
    const text = link.text().replace(/\s+/g, ' ');
    expect(text).toMatch(/^2026-02-14 . Monte Rosa . Marco . Gulliver$/);
    expect(wrapper.findComponent(SourceBadge).props('source')).toBe('gulliver');
    // the badge, then the arrow of a page on another site, end the line
    const end = link.element.lastElementChild!;
    expect(end.lastElementChild!.getAttribute('data-test')).toBe('external');
    expect(end.lastElementChild!.previousElementSibling!.classList).toContain('source-badge');
  });

  it('opens a c2c outing in the site, without the arrow of the other sites', () => {
    const wrapper = mountLink(c2cOuting());
    expect(wrapper.findComponent(RouterLinkStub).props('to')).toEqual({ name: 'outing', params: { id: 77 } });
    expect(wrapper.find('a[target="_blank"]').exists()).toBe(false);
    expect(wrapper.find('[data-test="external"]').exists()).toBe(false);
    expect(wrapper.findComponent(SourceBadge).props('source')).toBe('c2c');
  });

  it('has no author part without an author, and no link without a page', () => {
    const wrapper = mountLink(partnerOuting({ author: null, url: null }));
    expect(wrapper.find('a').exists()).toBe(false);
    expect(wrapper.find('[data-test="external"]').exists()).toBe(false);
    expect(wrapper.text().replace(/\s+/g, ' ')).toMatch(/^2026-02-14 . Monte Rosa . Gulliver$/);
  });

  it('shows the GPS track marker, before the site, when the outing has a track or a GPX file only', () => {
    const marker = (outing: PartnerOuting) => mountLink(outing).find('[data-test="gps-trace"]');
    expect(marker(partnerOuting({ has_track: true })).exists()).toBe(true);
    expect(marker(partnerOuting({ gpx_url: 'https://gulliver.it/gpx/1.gpx' })).exists()).toBe(true);
    expect(marker(partnerOuting()).exists()).toBe(false);
    expect(marker(partnerOuting({ has_track: false, gpx_url: null })).exists()).toBe(false);
    expect(marker(partnerOuting({ has_track: true })).element.nextElementSibling!.classList).toContain('source-badge');
  });

  it('has no role tag, whatever the waypoints of the outing', () => {
    const wrapper = mountLink(linkedOuting());
    expect(wrapper.find('[data-test="role"]').exists()).toBe(false);
    expect(wrapper.text()).not.toContain('summit');
  });
});
