import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';

import ProtectionAreaRules from './ProtectionAreaRules.vue';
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

// the names of the areas, in the order of the notice
const names = (wrapper: ReturnType<typeof mountNotice>) =>
  wrapper.findAll('.protection-area-name').map((name) => name.find('strong').text());

describe('ProtectionAreasNotice', () => {
  it("shows the text of Biodiv'Sports and its link at once, without our advice, which says the same", () => {
    const wrapper = mountNotice([area()]);
    expect(wrapper.findAll('.protection-area-description').map((p) => p.text().replace(/\s+/g, ' '))).toEqual([
      'Zone de tranquillité hivernale',
      'Pour ne pas le déranger : restez sur les traces.',
    ]);
    // advice, not a law: no rules and a species area
    expect(wrapper.find('.protection-area-status').text()).toBe('No legal obligation, but precautions for wildlife');
    expect(wrapper.find('.protection-area-source').text().replace(/\s+/g, ' ')).toBe(
      'Grouse and ptarmigan · Official information'
    );
    expect(wrapper.find('.protection-area-source a').attributes('href')).toBe(
      'https://biodiv-sports.fr/static/static_pages/?id=2'
    );
    expect(wrapper.find('details').exists()).toBe(false);
  });

  it('only begins a long text of an area unfolded from the start, until asked for the rest', async () => {
    const description = `Une réserve.<br />${'mot '.repeat(200)}fin.`;
    const wrapper = mountNotice([area({ description })]);
    const texts = () => wrapper.findAll('.protection-area-description').map((p) => p.text());
    expect(texts()[0]).toBe('Une réserve.');
    expect(texts()[1]).toMatch(/mot…$/);
    expect(texts().join('').length).toBeLessThan(310);
    await wrapper.find('.protection-area-more').trigger('click');
    expect(texts()[1]).toMatch(/fin\.$/);
    expect(wrapper.find('.protection-area-more').exists()).toBe(false);

    // a reserve whose rules are only in its text: whole; with its rules listed: shortened
    const reserve = (rules: CrossedArea['rules']) =>
      mountNotice([area({ kind: 'nature-reserve', description, rules })]).find('.protection-area-more');
    expect(reserve([]).exists()).toBe(false);
    expect(reserve([{ code: 'DOGS-LEASH', name: 'Chiens en laisse' }]).exists()).toBe(true);

    // areas that the user unfolds: whole at once
    const lines = mountNotice([area({ description }), area({ id: 2, title: 'Aigle royal' })]);
    expect(lines.findAll('.protection-area-description')[1]!.text()).toMatch(/fin\.$/);
    expect(lines.find('.protection-area-more').exists()).toBe(false);
  });

  it("gives our advice for an area that Biodiv'Sports does not describe", () => {
    const wrapper = mountNotice([area({ description: null })]);
    expect(wrapper.find('.protection-area-description').text()).toContain('keep to the existing tracks');
  });

  it('gives a pilot advice for the air, not the paths, on an area for flights', () => {
    const wrapper = mountNotice([area({ kind: 'birds-of-prey', aerial: true, description: null })]);
    expect(wrapper.find('.protection-area-description').text()).toContain('fly over the area above the height it sets');
  });

  it('shows the pictograms of the rules and what one means, and marks the area as regulated', async () => {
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
    expect(wrapper.find('.protection-area-regulated').text()).toBe('Regulated area');
    const rules = wrapper.findAll('.protection-area-rule');
    expect(rules[0]!.find('img').attributes('src')).toContain('DOGS-LEASH_111.svg');
    expect(rules.map((rule) => rule.attributes('aria-label')).sort()).toEqual([
      'Chiens autorisés, tenus en laisse',
      'Escalade réglementée',
    ]);
    // the first one from the start, then the one pointed at or tapped
    const tip = () => wrapper.find('.protection-area-rule-tip').text();
    expect(tip()).toContain(rules[0]!.attributes('aria-label'));
    expect(tip()).toContain('even a friendly dog frightens wildlife');
    await rules[1]!.trigger('mouseenter');
    expect(tip()).toContain('some routes close while birds nest');
    expect(rules[1]!.classes()).toContain('is-active');
    await rules[0]!.trigger('click');
    expect(tip()).toContain('even a friendly dog frightens wildlife');
    // no pictogram: a sign drawn as the pictograms are, a plane for the flights
    expect(rules[1]!.find('img').exists()).toBe(false);
    expect(rules[1]!.find('.is-fallback').exists()).toBe(true);
  });

  it('counts several areas, then shows a line for each set by law, the only one unfolded, and one line for the others', () => {
    const leash = { code: 'DOGS-LEASH', name: 'Chiens en laisse', pictogram: 'https://x/DOGS-LEASH.svg' };
    const fire = { code: 'FIRE-FORBIDDEN', name: 'Feu interdit', pictogram: 'https://x/FIRE.svg' };
    const summer = Array.from({ length: 12 }, (_, month) => month === (new Date().getMonth() + 6) % 12);
    const reserve = area({ id: 2, title: 'Réserve', kind: 'nature-reserve', rules: [leash, fire], period: null });
    const wrapper = mountNotice([
      area({ id: 1, title: 'Hors saison', period: summer }),
      reserve,
      area({ id: 3, title: 'En vigueur', rules: [], period: Array(12).fill(true) }),
    ]);
    expect(wrapper.find('p').text()).toBe('3 areas concerned by this route: 3 crossed');
    const lines = wrapper.findAll('details');
    expect(lines).toHaveLength(2);
    expect(lines.map((line) => line.attributes('open') !== undefined)).toEqual([true, false]);
    expect(names(wrapper)).toEqual(['Réserve', 'En vigueur', 'Hors saison']);
    // its signs under its name, then with their meaning, before the text
    expect(lines[0]!.findAll('summary .protection-area-signs img')).toHaveLength(2);
    expect(lines[0]!.findAll('.protection-area-rule img')).toHaveLength(2);
    expect(lines[0]!.find('.protection-area-rule-tip').exists()).toBe(true);
    // the others: their names, then all about each, without a second fold
    expect(lines[1]!.find('summary').text().replace(/\s+/g, ' ')).toBe('2 sensitive areas: En vigueur, Hors saison');
    expect(lines[1]!.findAll('details')).toHaveLength(0);
    expect(lines[1]!.findAll('.protection-area-status')).toHaveLength(1);
    expect(lines[1]!.findAll('.protection-area-description').length).toBeGreaterThan(2);
    // a single one keeps its line
    const alone = mountNotice([area({ id: 1, title: 'Seule' }), reserve]);
    expect(alone.find('.protection-area-group').exists()).toBe(false);
    expect(alone.findAll('details')).toHaveLength(2);
    expect(names(alone)).toEqual(['Réserve', 'Seule']);
    // two set by law: too much to read
    const two = mountNotice([1, 2].map((id) => area({ id, title: `${id}`, kind: 'nature-reserve' })));
    expect(two.findAll('details')).toHaveLength(2);
    expect(two.find('details[open]').exists()).toBe(false);
  });

  it('sums up the regulations of all the areas, each once, with where it applies', async () => {
    const rule = (code: string) => ({ code, name: code, pictogram: `https://x/${code}.svg` });
    const only = (...on: number[]) => Array.from({ length: 12 }, (_, month) => on.includes(month));
    const areas = [
      area({ id: 1, title: 'A', kind: 'nature-reserve', period: null, rules: [rule('DOGS-LEASH')] }),
      area({ id: 2, title: 'B', period: only(7), rules: [rule('FIRE-FORBIDDEN'), rule('DOGS-LEASH')] }),
      area({ id: 3, title: 'C', period: only(1), rules: [rule('CHASE-FORBIDDEN')] }),
    ];
    const sum = (props: Record<string, unknown>) => mountNotice(areas, props).findComponent(ProtectionAreaRules);
    const codes = (props: Record<string, unknown>) =>
      sum(props)
        .findAll('.protection-area-rule')
        .map((sign) => sign.attributes('aria-label'));
    expect(codes({}).sort()).toEqual(['CHASE-FORBIDDEN', 'DOGS-LEASH', 'FIRE-FORBIDDEN']);
    // an outing in August: not those of an area in force in February
    const outing = { documentType: 'o', dateStart: '2020-08-01', dateEnd: '2020-08-01' };
    expect(codes(outing).sort()).toEqual(['DOGS-LEASH', 'FIRE-FORBIDDEN']);
    const summed = sum(outing);
    await summed.find('[aria-label="DOGS-LEASH"]').trigger('mouseenter');
    const places = summed.find('.protection-area-rule-places').text();
    expect(places).toContain('A');
    expect(places).toContain('B (month 7 to month 7)');

    // a reserve whose regulations are not listed: the sum would miss them, unless it does not apply on the outing
    const reserve = (period: boolean[]) => area({ id: 4, title: 'D', kind: 'nature-reserve', period });
    const summedUp = (last: CrossedArea) =>
      mountNotice([...areas, last], outing)
        .text()
        .includes('B (month 7');
    expect(summedUp(reserve(only(7)))).toBe(false);
    expect(summedUp(reserve(only(1)))).toBe(true);

    // one area: its own signs are enough
    expect(mountNotice([areas[1]!]).findAllComponents(ProtectionAreaRules)).toHaveLength(1);
  });

  it('shows one line for one area cut in several polygons', () => {
    const wrapper = mountNotice([
      area({ id: 1, description: null }),
      area({ id: 2 }),
      area({ id: 3, title: 'Aigle royal' }),
    ]);
    expect(wrapper.find('p').text()).toBe('2 areas concerned by this route: 2 crossed');
    expect(names(wrapper)).toEqual(['Tétras-lyre - hiver', 'Aigle royal']);
    // the description of the polygon that has one
    expect(wrapper.find('.protection-area-description').text()).toContain('Zone de tranquillité');
  });

  it('puts the signs that matter most to the practice first', () => {
    const rule = (code: string) => ({ code, name: code, pictogram: `https://x/${code}.svg` });
    const rules = ['PICKING-FORBIDDEN', 'DOGS-LEASH', 'CLIMBING-REGULATED', 'SKI-TOURING-FORBIDDEN'].map(rule);
    const labels = (activities: string[]) =>
      mountNotice([area({ rules })], { activities })
        .findAll('.protection-area-rule')
        .map((rule) => rule.attributes('aria-label'));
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

  it('counts the areas crossed, very close and close, and shows them in this order', () => {
    const wrapper = mountNotice(
      [
        area({ id: 1, title: 'Beside', crossed: 0, distance: 56 }),
        area({ id: 2, title: 'Clipped', crossed: 12, distance: 0 }),
        area({ id: 3, title: 'Long', crossed: 34798, period: null }),
        area({ id: 4, title: 'Short', crossed: 176, period: null }),
      ],
      { documentType: 'o' }
    );
    expect(wrapper.find('p').text()).toBe('4 areas concerned by this outing: 2 crossed, 1 very close, and 1 close');
    const lines = wrapper.findAll('.protection-area-name');
    const relation = '.protection-area-relation';
    expect(
      lines.map((line) => [
        line.find('strong').text(),
        line.find(relation).exists() ? line.find(relation).text() : null,
      ])
    ).toEqual([
      ['Long', null],
      ['Short', null],
      ['Clipped', 'very close'],
      ['Beside', 'close'],
    ]);
    expect(wrapper.find('.protection-area-no-track').exists()).toBe(false);
  });

  it('follows the direction of the track', () => {
    const at = (id: number, position: number, crossed: number) =>
      area({ id, title: `${id}`, position, crossed, distance: crossed ? 0 : 60 });
    const wrapper = mountNotice([at(1, 30.5, 500), at(2, 4, 0), at(3, 12, 500)], { documentType: 'o' });
    expect(names(wrapper)).toEqual(['2', '3', '1']);
  });

  it('unfolds the only area when it is less than 20 m away, not farther', () => {
    const along = mountNotice([area({ crossed: 0, distance: 1 })], { documentType: 'o' });
    expect(along.find('p').text()).toBe('This outing passes close to a sensitive area:');
    expect(along.find('details.protection-area').exists()).toBe(false);

    const farther = mountNotice([area({ crossed: 0, distance: 60 })], { documentType: 'o' });
    expect(farther.find('details.protection-area').attributes('open')).toBeUndefined();
    expect(farther.find('summary .protection-area-relation').text()).toBe('close');
  });

  it('without a track, says that the area is close, unfolded, and that the passage is not known', () => {
    const wrapper = mountNotice([area({ crossed: null, distance: null })]);
    expect(wrapper.find('p').text()).toBe('This route passes close to a sensitive area:');
    expect(wrapper.find('details.protection-area').exists()).toBe(false);
    expect(wrapper.find('.protection-area-relation').exists()).toBe(false);
    expect(wrapper.find('.protection-area-no-track').exists()).toBe(true);
  });

  it('puts first the areas in force in the months of the outing, not in the current one', () => {
    const only = (...on: number[]) => Array.from({ length: 12 }, (_, month) => on.includes(month));
    const first = (dates: Record<string, string>, period: boolean[]) =>
      names(
        mountNotice([area({ id: 1, title: 'other', period: only(5) }), area({ id: 2, title: 'tested', period })], {
          documentType: 'o',
          ...dates,
        })
      )[0];
    expect(first({ dateStart: '2020-08-01', dateEnd: '2020-08-01' }, only(7))).toBe('tested');
    expect(first({ dateStart: '2020-08-01', dateEnd: '2020-08-01' }, only(6, 8))).toBe('other');
    // over the new year
    expect(first({ dateStart: '2020-12-31', dateEnd: '2021-01-02' }, only(0))).toBe('tested');
  });

  it('tells after the name whether the area is set by law, its period, in bold when it is in force, then how close it is', () => {
    const only = (...on: number[]) => Array.from({ length: 12 }, (_, month) => on.includes(month));
    const outing = { documentType: 'o', dateStart: '2020-08-01', dateEnd: '2020-08-01' };
    const details = (overrides: Partial<CrossedArea>) =>
      mountNotice([area(overrides)], outing)
        .findAll('.protection-area-detail')
        .map((detail) => [detail.element.tagName, detail.text()]);
    expect(details({ kind: 'nature-reserve', period: only(7), crossed: 0, distance: 50 })).toEqual([
      ['STRONG', 'Regulated area'],
      ['STRONG', 'month 7 to month 7'],
      ['SPAN', 'close'],
    ]);
    expect(details({ period: only(1) })).toEqual([['SPAN', 'month 1 to month 1']]);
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

  it('names the button to the map, which has only an icon', () => {
    const button = mountNotice([area()]).find('.protection-area-show');
    expect(button.text()).toBe('');
    expect(button.attributes('title')).toBe('Show on the map');
    expect(button.attributes('aria-label')).toBe('Show on the map');
  });

  it('speaks of the document: an outing crosses the areas, an image or an incident is in them', () => {
    expect(mountNotice([area()], { documentType: 'o' }).find('p').text()).toBe('This outing crosses a sensitive area:');
    expect(
      mountNotice([area(), area({ id: 2, title: 'Aigle royal' })], { documentType: 'i' })
        .find('p')
        .text()
    ).toBe('2 areas concerned by this place: 2 at this very place');
    // a Swiss area, without detail
    expect(mountNotice([], { documentType: 'x', swiss: true }).find('p').text()).toBe(
      'There are sensitive areas around this place. Please refer to the map.'
    );
  });
});
