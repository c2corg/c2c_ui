import { RouterLinkStub, shallowMount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import PartnerOutingRow from './PartnerOutingRow.vue';
import SourceBadge from './SourceBadge.vue';
import { c2cOuting, partnerOuting } from './fixtures';

import type { PartnerOuting } from '@/js/apis/partner-outings-service';

const mountRow = (outing: PartnerOuting, showConditions = false) =>
  shallowMount(PartnerOutingRow, {
    props: { outing, showConditions },
    global: {
      config: { globalProperties: { $gettext: (text: string) => text } as never },
      stubs: { RouterLink: RouterLinkStub, SourceBadge },
    },
  });

describe('PartnerOutingRow', () => {
  it('opens the page of a partner outing on the partner site, in a new tab', () => {
    const wrapper = mountRow(partnerOuting());
    const link = wrapper.find('a');
    expect(link.attributes()).toMatchObject({
      href: 'https://gulliver.it/gita/1/',
      target: '_blank',
      rel: 'noopener external',
      title: 'Open on Gulliver',
    });
    expect(wrapper.find('fa-icon-stub[icon="external-link-alt"]').exists()).toBe(true);
    expect(wrapper.findComponent(RouterLinkStub).exists()).toBe(false);
  });

  it('links a c2c outing inside the site, without the external icon', () => {
    const wrapper = mountRow(c2cOuting());
    expect(wrapper.findComponent(RouterLinkStub).props('to')).toEqual({ name: 'outing', params: { id: 77 } });
    expect(wrapper.find('a[target]').exists()).toBe(false);
    expect(wrapper.find('fa-icon-stub[icon="external-link-alt"]').exists()).toBe(false);
  });

  it('shows the source badge, the title, the first range and the credit line', () => {
    const wrapper = mountRow(partnerOuting());
    expect(wrapper.findComponent(SourceBadge).props('source')).toBe('gulliver');
    expect(wrapper.text()).toContain('Monte Rosa');
    expect(wrapper.find('.outing-area').text()).toBe('Monte Rosa');
    expect(wrapper.find('.outing-credit').text()).toBe('By Marco on Gulliver');
  });

  it('credits the site only when the author is unknown', () => {
    const wrapper = mountRow(partnerOuting({ author: null }));
    expect(wrapper.find('.outing-credit').text()).toBe('On Gulliver');
  });

  it('shows the rating as the source writes it, else the range of ski ratings', () => {
    expect(mountRow(partnerOuting()).find('.outing-rating').text()).toContain('BS');
    expect(mountRow(c2cOuting()).find('.outing-rating').text()).toContain('2.1–3.2');
    expect(
      mountRow(partnerOuting({ rating: null }))
        .find('.outing-rating')
        .exists()
    ).toBe(false);
  });

  it('falls back to the first area when there is no range', () => {
    const wrapper = mountRow(c2cOuting());
    expect(wrapper.find('.outing-area').text()).toBe('Haute-Savoie');
  });
});

describe('PartnerOutingRow, GPX track', () => {
  it('links the GPX file of the track in a new tab', () => {
    const gpx = 'https://www.gulliver.it/gpx/1.gpx';
    const link = mountRow(partnerOuting({ gpx_url: gpx })).find('[data-test="gpx"]');
    expect(link.element.tagName).toBe('A');
    expect(link.attributes()).toMatchObject({
      href: gpx,
      target: '_blank',
      rel: 'noopener noreferrer',
      title: 'GPX track',
    });
    expect(link.text()).toBe('GPX');
  });

  it('keeps the GPX link out of the link of the row: no link holds another', () => {
    for (const outing of [
      partnerOuting({ gpx_url: 'https://www.gulliver.it/gpx/1.gpx' }),
      c2cOuting({ gpx_url: 'https://x.it/1.gpx' }),
    ]) {
      const wrapper = mountRow(outing);
      expect(wrapper.findAll('a')).toHaveLength(2);
      expect(wrapper.element.querySelector('a a')).toBeNull();
      expect(wrapper.find('[data-test="outing-link"] [data-test="gpx"]').exists()).toBe(false);
      expect(wrapper.find('.partner-outing-row > [data-test="gpx"]').exists()).toBe(true);
    }
  });

  it.each([null, undefined, 'http://www.gulliver.it/gpx/1.gpx', 'javascript:alert(1)', ''])(
    'shows no GPX link for %s',
    (gpx_url) => {
      expect(mountRow(partnerOuting({ gpx_url })).find('[data-test="gpx"]').exists()).toBe(false);
    }
  );
});

describe('PartnerOutingRow, stored track', () => {
  it('shows a track icon only when the API stores a track of the outing', () => {
    expect(
      mountRow(partnerOuting({ has_track: true }))
        .find('[data-test="track"]')
        .attributes('title')
    ).toBe('Track shown on the map');
    expect(
      mountRow(partnerOuting({ has_track: false }))
        .find('[data-test="track"]')
        .exists()
    ).toBe(false);
    expect(mountRow(partnerOuting()).find('[data-test="track"]').exists()).toBe(false);
  });
});

describe('PartnerOutingRow, new and approximate', () => {
  it('tags an outing that is new since the last visit', () => {
    const wrapper = shallowMount(PartnerOutingRow, {
      props: { outing: partnerOuting(), isNew: true },
      global: {
        config: { globalProperties: { $gettext: (text: string) => text } as never },
        stubs: { RouterLink: RouterLinkStub, SourceBadge },
      },
    });
    expect(wrapper.find('[data-test="new"]').text()).toBe('New');
    expect(mountRow(partnerOuting()).find('[data-test="new"]').exists()).toBe(false);
  });

  it('says when the location is only the summit or the middle of the area', () => {
    const geometry = (quality: string) => ({ geom: '{}', quality });
    expect(
      mountRow(partnerOuting({ geometry: geometry('summit') }))
        .find('[data-test="approximate"]')
        .attributes('title')
    ).toBe('Approximate location');
    expect(
      mountRow(partnerOuting({ geometry: geometry('area_centroid') }))
        .find('[data-test="approximate"]')
        .exists()
    ).toBe(true);
    expect(
      mountRow(partnerOuting({ geometry: geometry('start') }))
        .find('[data-test="approximate"]')
        .exists()
    ).toBe(false);
    expect(mountRow(partnerOuting()).find('[data-test="approximate"]').exists()).toBe(false);
  });

  describe('conditions', () => {
    it('shows nothing more by default', () => {
      const wrapper = mountRow(c2cOuting({ conditions: 'Powder' }));
      expect(wrapper.find('[data-test="conditions"]').exists()).toBe(false);
      expect(wrapper.classes()).not.toContain('has-conditions');
    });

    it('shows the conditions of a c2c outing under its line, as markdown', () => {
      const wrapper = mountRow(c2cOuting({ conditions: 'Good **powder**' }), true);
      const conditions = wrapper.find('[data-test="conditions"]');
      expect(conditions.find('strong').text()).toBe('powder');
      expect(conditions.text()).toBe('Good powder');
      expect(wrapper.classes()).toContain('has-conditions');
    });

    it('shows nothing for an outing without conditions, nor for an outing of another site', () => {
      for (const outing of [c2cOuting(), c2cOuting({ conditions: ' ' }), partnerOuting({ conditions: 'Powder' })]) {
        const wrapper = mountRow(outing, true);
        expect(wrapper.find('[data-test="conditions"]').exists()).toBe(false);
        expect(wrapper.classes()).not.toContain('has-conditions');
      }
    });

    it('unfolds them on a click or from the keyboard, with a link to the outing when the API cut them', async () => {
      const wrapper = mountRow(c2cOuting({ conditions: 'Powder on the …' }), true);
      const conditions = wrapper.find('[data-test="conditions"]');
      expect(conditions.classes()).not.toContain('is-unfolded');
      expect(conditions.attributes('aria-expanded')).toBe('false');
      expect(wrapper.find('[data-test="conditions-more"]').exists()).toBe(false);

      await conditions.trigger('click');
      expect(conditions.classes()).toContain('is-unfolded');
      expect(conditions.attributes('aria-expanded')).toBe('true');
      const more = wrapper.findAllComponents(RouterLinkStub).find((link) => link.text() === '…')!;
      expect(more.props('to')).toEqual({ name: 'outing', params: { id: 77 } });

      await conditions.trigger('keydown', { key: 'Enter' });
      expect(conditions.classes()).not.toContain('is-unfolded');
      await conditions.trigger('keydown', { key: ' ' });
      expect(conditions.classes()).toContain('is-unfolded');
    });

    it('has no link to the outing when the conditions are whole', async () => {
      const wrapper = mountRow(c2cOuting({ conditions: 'Powder' }), true);
      await wrapper.find('[data-test="conditions"]').trigger('click');
      expect(wrapper.find('[data-test="conditions-more"]').exists()).toBe(false);
    });
  });
});

describe('PartnerOutingRow, flowing on a phone', () => {
  const mountOn = (isMobile: boolean, flowOnMobile = true, overrides: Partial<PartnerOuting> = {}) =>
    shallowMount(PartnerOutingRow, {
      props: {
        outing: partnerOuting({ has_track: true, gpx_url: 'https://www.gulliver.it/gpx/1.gpx', ...overrides }),
        isNew: true,
        flowOnMobile,
      },
      global: {
        config: { globalProperties: { $gettext: (text: string) => text, $screen: { isMobile } } as never },
        stubs: { RouterLink: RouterLinkStub, SourceBadge },
      },
    });

  it('ends the block with the credit, under the badge, and keeps the rest of the row', () => {
    const wrapper = mountOn(true, true, { gpx_url: null });
    expect(wrapper.classes()).toContain('is-flowing');
    const link = wrapper.find('[data-test="outing-link"]');
    expect(link.classes()).not.toContain('is-flex');
    expect(link.element.lastElementChild!.classList).toContain('outing-credit');
    expect(wrapper.findAll('.outing-credit')).toHaveLength(1);
    for (const kept of ['[data-test="new"]', '[data-test="track"]', '.external-icon']) {
      expect(wrapper.find(kept).exists()).toBe(true);
    }
  });

  it('puts the GPX link after the credit, both out of the link of the row', () => {
    const wrapper = mountOn(true);
    expect(wrapper.find('[data-test="outing-link"] .outing-credit').exists()).toBe(false);
    expect(wrapper.findAll('.outing-credit')).toHaveLength(1);
    const credit = wrapper.find('.partner-outing-row > .outing-credit');
    expect(credit.element.nextElementSibling!.getAttribute('data-test')).toBe('gpx');
  });

  it('ends each item with the bullet of the next one, and keeps the pin with the area', () => {
    const wrapper = mountOn(true, true, {
      geometry: { geom: '{"type":"Point","coordinates":[0,0]}', quality: 'summit' },
    });
    // the bullets are drawn after these, so that no line starts with one; spaces part the items
    expect(wrapper.find('.outing-title').classes()).toContain('has-next');
    expect(wrapper.find('.outing-rating').classes()).toContain('has-next');
    expect(wrapper.find('.outing-rating').text()).not.toContain('•');
    const text = wrapper.find('.partner-outing-main').element.textContent!.replace(/\s+/g, ' ');
    expect(text).toContain('Monte Rosa BS Monte Rosa');
    expect(wrapper.findAll('[data-test="approximate"]')).toHaveLength(1);
    expect(wrapper.find('.outing-area [data-test="approximate"]').exists()).toBe(true);
  });

  it.each([
    ['on a wider screen', false, true],
    ['on a page that does not ask for it', true, false],
  ])('keeps its columns %s', (_, isMobile, flowOnMobile) => {
    const wrapper = mountOn(isMobile, flowOnMobile);
    expect(wrapper.classes()).not.toContain('is-flowing');
    expect(wrapper.find('[data-test="outing-link"]').classes()).toContain('is-flex');
    expect(wrapper.find('.partner-outing-main > .outing-credit').exists()).toBe(true);
  });
});
