import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';

import ProtectionAreasNotice from './ProtectionAreasNotice.vue';

import type { CrossedArea } from '@/components/map/protection-crossing';
import { fakeGettext, fakeNgettext } from '@/js/gettext-test-utils';

const area = (overrides: Partial<CrossedArea> = {}): CrossedArea => ({
  id: 1,
  title: 'Tétras-lyre - hiver',
  kind: 'grouse',
  infoUrl: 'https://biodiv-sports.fr/static/static_pages/?id=2',
  description: 'Zone de tranquillité&nbsp;hivernale<br />Pour ne pas le <b>déranger</b> : restez sur les traces.',
  period: Array.from({ length: 12 }, (_, month) => month < 4 || month === 11),
  rules: [],
  crossed: 500,
  distance: 0,
  ...overrides,
});

const mountNotice = (areas: CrossedArea[], props: Record<string, unknown> = {}) =>
  mount(ProtectionAreasNotice, {
    props: { areas, ...props },
    global: {
      directives: { translate: {} },
      stubs: { FaIcon: true },
      config: {
        globalProperties: {
          $gettext: fakeGettext,
          $ngettext: fakeNgettext,
          $dateUtils: {
            month: (month: number) => `month ${month}`,
            hasSinglePeriod: () => true,
          },
          $language: { current: 'en' },
        } as never,
      },
    },
  });

describe('ProtectionAreasNotice', () => {
  it('says what to do in plain words, and folds the official description and its link', () => {
    const wrapper = mountNotice([area()]);
    expect(wrapper.find('.protection-area-advice').text()).toContain('keep to the existing tracks');
    // advice, not a law: no rules and a species area
    expect(wrapper.find('.protection-area-header .tag').text()).toBe('Recommended');
    // the name is no link any more: the official page is under "Learn more"
    expect(wrapper.find('.protection-area-header a').exists()).toBe(false);
    const more = wrapper.find('details.protection-area-more');
    expect(more.findAll('p').map((p) => p.text().replace(/\s+/g, ' '))).toEqual([
      'Zone de tranquillité hivernale',
      'Pour ne pas le déranger : restez sur les traces.',
      'Grouse and ptarmigan · Official information',
    ]);
    expect(more.find('a').attributes('href')).toBe('https://biodiv-sports.fr/static/static_pages/?id=2');
  });

  it('gives a pilot advice for the air, not the paths, on an area for flights', () => {
    const wrapper = mountNotice([area({ kind: 'birds-of-prey', aerial: true })]);
    expect(wrapper.find('.protection-area-advice').text()).toContain('fly over the area above the height it sets');
  });

  it('shows the pictograms of the rules with their meaning, and marks the area as regulated', async () => {
    const wrapper = mountNotice(
      [
        area({
          kind: 'nature-reserve',
          rules: [
            {
              code: 'DOGS-LEASH',
              name: 'Chiens autorisés, tenus en laisse',
              pictogram: 'https://biodiv-sports.fr/media/upload/rules/DOGS-LEASH_111.svg',
            },
            { code: 'CLIMBING-REGULATED', name: 'Escalade réglementée', pictogram: 'https://x/NONE.svg' },
          ],
        }),
      ],
      { activities: ['hiking'] }
    );
    expect(wrapper.find('.protection-area-header .tag').text()).toBe('Regulated');
    const rules = wrapper.findAll('.protection-area-rule');
    expect(rules[0]!.find('img').attributes('src')).toContain('DOGS-LEASH_111.svg');
    // its meaning under the signs, once pointed at or tapped
    expect(wrapper.find('.protection-area-rule-tip').text()).toBe('Point at or tap a sign to see what it means.');
    await rules[0]!.trigger('click');
    expect(wrapper.find('.protection-area-rule-tip').text()).toContain('even a friendly dog frightens wildlife');
    expect(rules[0]!.attributes('aria-label')).toBe('Chiens autorisés, tenus en laisse');
    // no pictogram: a sign drawn as the pictograms are, a plane for the flights
    expect(rules[1]!.find('img').exists()).toBe(false);
    expect(rules[1]!.find('.protection-area-rule-fallback').exists()).toBe(true);
  });

  it('sums several areas up: their signs once, then one folded line each, those in force first', async () => {
    const leash = { code: 'DOGS-LEASH', name: 'Chiens en laisse', pictogram: 'https://x/DOGS-LEASH.svg' };
    const fire = { code: 'FIRE-FORBIDDEN', name: 'Feu interdit', pictogram: 'https://x/FIRE.svg' };
    const summer = Array.from({ length: 12 }, (_, month) => month === (new Date().getMonth() + 6) % 12);
    const wrapper = mountNotice([
      area({ id: 1, title: 'Hors saison', period: summer }),
      area({ id: 2, title: 'Réserve', kind: 'nature-reserve', rules: [leash, fire], period: null }),
      area({ id: 3, title: 'En vigueur', rules: [leash], period: Array(12).fill(true) }),
    ]);
    expect(wrapper.find('p').text()).toBe('This route crosses 3 sensitive areas · 2 regulated · 1 in force this month');
    // the signs of all the areas, each once
    const signs = wrapper.findAll(':scope > .protection-area-rules .protection-area-rule');
    expect(signs.map((sign) => sign.attributes('aria-label'))).toEqual(['Chiens en laisse', 'Feu interdit']);
    await signs[0]!.trigger('click');
    expect(wrapper.find(':scope > .protection-area-rule-tip').text().replace(/\s+/g, ' ')).toContain(
      'Chiens en laisse · 2 areas · Dogs on a lead'
    );
    // one folded line each: in force this month, then set by law, then the others
    const lines = wrapper.findAll('details.protection-area');
    expect(lines.map((line) => line.find('summary strong').text())).toEqual(['En vigueur', 'Réserve', 'Hors saison']);
    expect(lines.every((line) => line.attributes('open') === undefined)).toBe(true);
    expect(lines[1]!.findAll('.protection-area-mini-rules img')).toHaveLength(2);
    // a line unfolded shows it all: no second fold for the description
    expect(lines[0]!.find('details').exists()).toBe(false);
    expect(lines[0]!.find('.protection-area-more').text()).toContain('Zone de tranquillité');
  });

  it('shows one line for one area cut in several polygons', () => {
    const wrapper = mountNotice([
      area({ id: 1, description: null }),
      area({ id: 2 }),
      area({ id: 3, title: 'Aigle royal' }),
    ]);
    expect(wrapper.find('p').text()).toMatch(/^This route crosses 2 sensitive areas/);
    const lines = wrapper.findAll('details.protection-area');
    expect(lines.map((line) => line.find('summary strong').text())).toEqual(['Tétras-lyre - hiver', 'Aigle royal']);
    // the description of the polygon that has one
    expect(lines[0]!.find('.protection-area-more').text()).toContain('Zone de tranquillité');
  });

  it('puts the signs that matter most to the practice first', () => {
    const rule = (code: string) => ({ code, name: code, pictogram: `https://x/${code}.svg` });
    const rules = ['PICKING-FORBIDDEN', 'DOGS-LEASH', 'CLIMBING-REGULATED', 'SKI-TOURING-FORBIDDEN'].map(rule);
    const labels = (activities: string[]) =>
      mountNotice([area({ rules })], { activities })
        .findAll('.protection-area-rule')
        .map((sign) => sign.attributes('aria-label'));
    expect(labels(['skitouring'])).toEqual([
      'SKI-TOURING-FORBIDDEN',
      'DOGS-LEASH',
      'PICKING-FORBIDDEN',
      'CLIMBING-REGULATED',
    ]);
    expect(labels(['rock_climbing'])).toEqual([
      'CLIMBING-REGULATED',
      'DOGS-LEASH',
      'PICKING-FORBIDDEN',
      'SKI-TOURING-FORBIDDEN',
    ]);
  });

  it('keeps one area unfolded, without summary', () => {
    const wrapper = mountNotice([area()]);
    expect(wrapper.find('details.protection-area').exists()).toBe(false);
    expect(wrapper.find('p').text()).toBe('This route crosses a sensitive area:');
  });

  it('tells the areas crossed from those nearby, with the length or the distance, crossed first', () => {
    const wrapper = mountNotice(
      [
        area({ id: 1, title: 'Beside', crossed: 0, distance: 56 }),
        area({ id: 2, title: 'Clipped', crossed: 12, distance: 0 }),
        area({ id: 3, title: 'Long', crossed: 34798, period: null }),
        area({ id: 4, title: 'Short', crossed: 176, period: null }),
      ],
      { documentType: 'o' }
    );
    expect(wrapper.find('p').text()).toMatch(/^This outing crosses 2 sensitive areas · 2 nearby/);
    const lines = wrapper.findAll('details.protection-area');
    expect(
      lines.map((line) => [line.find('summary strong').text(), line.find('.protection-area-relation').text()])
    ).toEqual([
      ['Long', '· crossed over 35 km'],
      ['Short', '· crossed over 180 m'],
      ['Beside', '· 60 m away'],
      ['Clipped', '· less than 20 m away'],
    ]);
    expect(wrapper.find('.protection-area-no-track').exists()).toBe(false);
  });

  it('unfolds the only area when it is less than 20 m away, not farther', () => {
    const along = mountNotice([area({ crossed: 0, distance: 1 })], { documentType: 'o' });
    expect(along.find('p').text()).toBe('This outing passes close to a sensitive area:');
    expect(along.find('details.protection-area').exists()).toBe(false);

    const farther = mountNotice([area({ crossed: 0, distance: 60 })], { documentType: 'o' });
    expect(farther.find('details.protection-area').attributes('open')).toBeUndefined();
    expect(farther.find('summary.protection-area-header').text()).toContain('60 m away');
  });

  it('without a track, says that the area is close, unfolded, and that the passage is not known', () => {
    const wrapper = mountNotice([area({ crossed: null, distance: null })]);
    expect(wrapper.find('p').text()).toBe('This route passes close to a sensitive area:');
    expect(wrapper.find('details.protection-area').exists()).toBe(false);
    expect(wrapper.find('.protection-area-relation').exists()).toBe(false);
    expect(wrapper.find('.protection-area-no-track').exists()).toBe(true);
  });

  it('marks the areas in force in the months of the outing, not in the current one', () => {
    const only = (...on: number[]) => Array.from({ length: 12 }, (_, month) => on.includes(month));
    const tags = (dates: Record<string, string>, period: boolean[]) =>
      mountNotice([area({ period })], { documentType: 'o', ...dates })
        .findAll('.tag.is-warning')
        .map((tag) => tag.text());
    expect(tags({ dateStart: '2020-08-01', dateEnd: '2020-08-01' }, only(7))).toEqual(['in force that month']);
    expect(tags({ dateStart: '2020-08-01', dateEnd: '2020-08-01' }, only(6, 8))).toEqual([]);
    // over the new year
    expect(tags({ dateStart: '2020-12-31', dateEnd: '2021-01-02' }, only(0))).toEqual(['in force that month']);
  });

  it('asks the map to show an area, with all its parts', async () => {
    const wrapper = mountNotice([area({ id: 1 }), area({ id: 2 }), area({ id: 3, title: 'Aigle royal' })]);
    // the page does not hear the click: the map closes its card at a click outside it
    const heard = vi.fn();
    wrapper.element.addEventListener('click', heard);
    await wrapper.find('.protection-area-show').trigger('click');
    expect(heard).not.toHaveBeenCalled();
    expect(wrapper.emitted('show-on-map')).toEqual([[[1, 2]]]);
  });

  it('speaks of the document: an outing crosses the areas, an image or an incident is in them', () => {
    expect(mountNotice([area()], { documentType: 'o' }).find('p').text()).toBe('This outing crosses a sensitive area:');
    expect(
      mountNotice([area(), area({ id: 2, title: 'Aigle royal' })], { documentType: 'i' })
        .find('p')
        .text()
    ).toMatch(/^This place is in 2 sensitive areas/);
    // a Swiss area, without detail
    expect(mountNotice([], { documentType: 'x', swiss: true }).find('p').text()).toBe(
      'There are sensitive areas around this place. Please refer to the map.'
    );
  });
});
