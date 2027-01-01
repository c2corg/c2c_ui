import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import TransportInformation from './TransportInformation.vue';
import type { TransportFeature } from './transport';

import { HttpError } from '@/js/apis/http';
import transportService from '@/js/apis/transport-service';
import { addDays, isoDate, mondayOf } from '@/js/transport-utils';

vi.mock('@/js/apis/transport-service', () => ({
  default: { getStopSchedules: vi.fn(), getLineSchedules: vi.fn() },
}));
const getStop = vi.mocked(transportService.getStopSchedules);
const getLine = vi.mocked(transportService.getLineSchedules);

const today = isoDate(new Date());
const nextWeek = addDays(mondayOf(today), 7);
const week = { first_day: today, last_day: addDays(today, 6) };
const everyDay = [1, 2, 3, 4, 5, 6, 7];

const gettext = (text: string, values?: Record<string, unknown>) =>
  text.replace(/%\{(\w+)\}/g, (_, name: string) => String(values?.[name]));
const mountCard = (feature: TransportFeature, onClosed = () => {}) =>
  mount(TransportInformation, {
    props: { feature, onClosed },
    global: {
      config: { globalProperties: { $gettext: gettext, $language: { current: 'en' } } as never },
      stubs: {
        FaIcon: true,
        CloseButton: true,
        RouterLink: { props: ['to'], template: '<a class="router-link" :data-to="JSON.stringify(to)"><slot /></a>' },
      },
    },
  });

const stop: TransportFeature = {
  kind: 'stop',
  name: 'Gare Routière',
  lines: 'Y02,Y94',
  modes: 'bus',
  navitia_id: 'stop_area:R74:1141485',
  lon: 6.77,
  lat: 46.05,
};
const line: TransportFeature = {
  kind: 'line',
  ref: 'Y02',
  name: 'Bus Y02 : Annemasse → Sixt',
  network: 'Cars Région Haute-Savoie',
  mode: 'bus',
  colour: '#afca0b',
  rels: '123,456',
  navitia_id: 'line:R74:Y02',
  lon: 6.5,
  lat: 46.1,
};

const nothingLinked = { waypoints: [], waypoint_ids: [], routes: [], outings: [] };
const linked = {
  waypoints: [{ document_id: 11, title: 'Parking du lac', waypoint_type: 'access', distance: 0.4 }],
  waypoint_ids: [11, 12, 13],
  routes: [{ document_id: 22, title: 'Tour du lac' }],
  outings: [{ document_id: 33, title: 'Tour du lac en hiver', date_end: '2026-01-02' }],
};
const stopAnswer = (times: string[], extra: object = {}, days = everyDay) =>
  ({
    ...week,
    lines: [
      {
        route_id: 'r',
        code: 'Y02',
        color: 'AFCA0B',
        mode: 'Coach',
        direction: 'Annemasse',
        departures: times.map((time) => ({ time, days, on_demand: time === '17:00' })),
      },
    ],
    published: true,
    next_date: null,
    associations: nothingLinked,
    ...extra,
  }) as never;

type Card = ReturnType<typeof mountCard>;
const times = (card: Card) => card.findAll('.transport-time').map((time) => time.text());
const weekButtons = (card: Card) => card.findAll('.transport-week button');

describe('TransportInformation', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    getStop.mockResolvedValue(stopAnswer(['06:05', '17:00']));
  });

  it('shows the departures of the stop in the week, and the days they are for', async () => {
    const card = mountCard(stop);
    await flushPromises();
    expect(getStop).toHaveBeenCalledWith({
      date: today,
      navitia_id: 'stop_area:R74:1141485',
      lang: 'en',
    });
    expect(card.find('h2').text()).toBe('Gare Routière');
    expect(card.find('.transport-departures .transport-badge').attributes('style')).toContain('rgb(175, 202, 11)');
    expect(times(card)).toEqual(['06:05', '17:00']);
    expect(card.find('.transport-departures dt').text()).toBe('Every day');
    expect(card.findAll('.transport-time.is-on-demand')).toHaveLength(1);
    expect(card.text()).toContain('booked beforehand');
  });

  it('folds the departures of a very frequent line', async () => {
    getStop.mockResolvedValue(stopAnswer(Array.from({ length: 30 }, (_, i) => `08:${10 + i}`)));
    const card = mountCard(stop);
    await flushPromises();
    expect(times(card)).toHaveLength(0);
    const button = card.find('.transport-departures button');
    expect(button.text().replace(/\s+/g, ' ')).toBe('08:10 – 08:39 · 30 departures');
    await button.trigger('click');
    expect(times(card)).toHaveLength(30);
  });

  it('shows a row per line at a stop with many lines, and its times when it is opened', async () => {
    const lines = Array.from({ length: 8 }, (_, i) => ({
      route_id: `r${i}`,
      code: `Y${i}`,
      mode: 'Coach',
      direction: 'Annemasse',
      departures: ['06:05', '08:00', '12:00', '18:10'].map((time, index) => ({
        time,
        days: index ? everyDay : [1, 2, 3, 4, 5],
        on_demand: false,
      })),
    }));
    getStop.mockResolvedValue(stopAnswer([], { lines, associations: linked }));
    const card = mountCard(stop);
    await flushPromises();
    const rows = () => card.findAll('.transport-departures-row');
    expect(rows()).toHaveLength(6);
    expect(times(card)).toHaveLength(0);
    expect(rows()[0].text()).toContain('06:05 – 18:10');
    await rows()[0].trigger('click');
    expect(rows()[0].attributes('aria-expanded')).toBe('true');
    expect(times(card)).toContain('12:00');
    await card.find('.transport-more-lines').trigger('click');
    expect(rows()).toHaveLength(8);

    // on Saturday the three departures hold in the row: nothing to open
    await card.findAll('.transport-day-filter button')[6].trigger('click');
    expect(rows()[0].element.tagName).toBe('DIV');
    expect(rows()[0].text()).toMatch(/08:00\s+12:00\s+18:10/);
    expect(times(card)).toHaveLength(0);
    expect(card.findAll('.transport-shortcuts button').map((button) => button.text())).toEqual(['Routes', 'Outings']);
  });

  it('tells when the API does not have the whole week', async () => {
    getStop.mockResolvedValue(stopAnswer(['06:05'], { last_day: addDays(today, 2) }));
    const card = mountCard(stop);
    await flushPromises();
    expect(card.text()).toContain('only the first days are shown');
  });

  it('moves from a week to the next, and not before this one', async () => {
    const card = mountCard(stop);
    await flushPromises();
    expect(weekButtons(card)[0].attributes('disabled')).toBeDefined();
    await weekButtons(card)[1].trigger('click');
    await flushPromises();
    expect(getStop).toHaveBeenLastCalledWith(expect.objectContaining({ date: nextWeek }));
    expect(weekButtons(card)[0].attributes('disabled')).toBeUndefined();
  });

  it('says when nothing runs, and searches the next day of service only when asked', async () => {
    getStop.mockResolvedValueOnce(stopAnswer([]));
    getStop.mockResolvedValueOnce(stopAnswer([], { next_date: addDays(today, 5) }));
    const card = mountCard(stop);
    await flushPromises();
    expect(card.find('.transport-message').text()).toContain('No service this week.');
    expect(getStop.mock.calls[0][0]).not.toHaveProperty('search_next');
    expect(card.find('.transport-next').text()).toBe('Find the next day of service');
    await card.find('.transport-next').trigger('click');
    await flushPromises();
    expect(getStop).toHaveBeenLastCalledWith(expect.objectContaining({ date: today, search_next: true }));
    expect(card.find('.transport-next').text()).toContain('Next service:');
    await card.find('.transport-next').trigger('click');
    await flushPromises();
    expect(getStop).toHaveBeenLastCalledWith(expect.objectContaining({ date: addDays(today, 5) }));
    expect(times(card)).toEqual(['06:05', '17:00']);
  });

  it('says when there is no service at all in the next days', async () => {
    getStop.mockResolvedValue(stopAnswer([]));
    const card = mountCard(stop);
    await flushPromises();
    await card.find('.transport-next').trigger('click');
    await flushPromises();
    expect(card.find('.transport-message').text()).toContain('None in the next 30 days.');
    expect(card.find('.transport-next').exists()).toBe(false);
  });

  it('does not take a week without timetable yet for a week without service', async () => {
    getStop.mockResolvedValue(stopAnswer([], { published: false, lines: [] }));
    const card = mountCard(stop);
    await flushPromises();
    expect(card.find('.transport-message').text()).toBe('Unknown timetable');
    // nothing to search either
    expect(card.find('.transport-next').exists()).toBe(false);
    expect(weekButtons(card)).toHaveLength(2);
  });

  it('shows the timetable of a line, the trips of the same days together, a direction at a time', async () => {
    const weekdays = [1, 2, 3, 4, 5];
    getLine.mockResolvedValue({
      ...week,
      line: { line_id: 'line:R74:Y02', code: 'Y02', name: 'Annemasse - Sixt', network: 'Haute-Savoie', mode: 'Coach' },
      published: true,
      directions: [
        {
          direction: 'Sixt',
          stops: [{ name: 'Annemasse' }, { name: 'Taninges' }, { name: 'Sixt' }],
          trips: [
            { times: ['06:05', null, '07:45'], days: weekdays, on_demand: false },
            { times: ['09:05', null, '10:45'], days: [6], on_demand: true },
            { times: ['17:05', null, null], days: weekdays, on_demand: false },
          ],
        },
        {
          direction: 'Annemasse',
          stops: [{ name: 'Sixt' }, { name: 'Annemasse' }],
          trips: [{ times: ['08:00', '09:40'], days: everyDay, on_demand: false }],
        },
      ],
      next_date: null,
      associations: nothingLinked,
    } as never);
    const card = mountCard(line);
    await flushPromises();
    expect(getLine).toHaveBeenCalledWith({ navitia_id: 'line:R74:Y02', date: today, lang: 'en' });
    // the line of Navitia, as it may not be the one of the map
    expect(card.find('a[href="https://www.navitia.io"]').attributes('title')).toBe(
      'Haute-Savoie · Y02 · Annemasse - Sixt'
    );
    const cells = (rows: string) =>
      card.findAll(`.transport-trips ${rows}`).map((row) => row.findAll('th, td').map((cell) => cell.text()));
    expect(cells('thead tr')[0]).toEqual(['Stops', 'Mon–Fri', 'Sat']);
    expect(card.findAll('.transport-trips thead th')[1].attributes('colspan')).toBe('2');
    // a stop where nothing calls this week is left out
    expect(cells('tbody tr')).toEqual([
      ['Annemasse', '06:05', '17:05', '09:05'],
      ['Sixt', '07:45', '–', '10:45'],
    ]);
    expect(card.findAll('.transport-trips tbody .is-on-demand')).toHaveLength(2);
    expect(card.text()).toContain('booked beforehand');

    await card.findAll('.transport-direction')[1].trigger('click');
    expect(cells('thead tr')).toEqual([['Stops', 'Every day']]);
    expect(cells('tbody tr')).toEqual([
      ['Sixt', '08:00'],
      ['Annemasse', '09:40'],
    ]);
  });

  it('links to the documents the stop leads to, and to the lists of all of them', async () => {
    getStop.mockResolvedValue(stopAnswer(['06:05'], { associations: linked }));
    const card = mountCard(stop);
    await flushPromises();
    const targets = (selector: string) =>
      card.findAll(selector).map((link) => JSON.parse(link.attributes('data-to')!) as unknown);
    expect(targets('.transport-linked li .router-link')).toEqual([
      { name: 'waypoint', params: { id: 11 } },
      { name: 'route', params: { id: 22 } },
      { name: 'outing', params: { id: 33 } },
    ]);
    expect(targets('.transport-all')).toEqual([
      { name: 'routes', query: { w: '11,12,13' } },
      { name: 'outings', query: { w: '11,12,13' } },
    ]);
  });

  it('shows the first documents, then the others when asked for', async () => {
    const waypoints = [1, 2, 3, 4, 5].map((id) => ({
      document_id: id,
      title: `Parking ${id}`,
      waypoint_type: 'access',
      distance: id,
    }));
    getStop.mockResolvedValue(stopAnswer(['06:05'], { associations: { ...nothingLinked, waypoints } }));
    const card = mountCard(stop);
    await flushPromises();
    expect(card.find('.transport-linked h3').text()).toBe('Waypoints linked to this stop');
    expect(card.findAll('.transport-linked li')).toHaveLength(3);
    const more = card.find('.transport-linked-more button');
    expect(more.text()).toBe('2 more…');
    await more.trigger('click');
    expect(card.findAll('.transport-linked li')).toHaveLength(5);
  });

  it.each([
    [404, 'Unknown timetable'],
    [429, 'Too many requests, please try again in a moment.'],
    [500, 'The timetable is not available right now.'],
  ])('explains a %s answer', async (status, message) => {
    getStop.mockRejectedValue(new HttpError('', '', {} as never, { status } as never));
    const card = mountCard(stop);
    await flushPromises();
    expect(card.find('.transport-message').text()).toBe(message);
  });

  it.each([
    [429, 'too_many_timetables', 'You have looked up a lot of timetables'],
    [429, 'daily_budget_reached', 'Camptocamp has reached its daily limit'],
    [503, 'navitia_budget_exceeded', 'Camptocamp has reached its daily limit'],
  ])('tells whose daily limit is reached (%s %s)', async (status, description, message) => {
    const data = { status: 'error', errors: [{ location: 'body', name: 'navitia', description }] };
    getStop.mockRejectedValue(new HttpError('', '', {} as never, { status, data } as never));
    const card = mountCard(stop);
    await flushPromises();
    expect(card.find('.transport-message').text()).toContain(message);
    expect(card.find('.transport-message').text()).toContain('try again tomorrow');
  });

  it.each([line, stop])('asks nothing for what Navitia does not have', async (feature) => {
    const card = mountCard({ ...feature, navitia_id: undefined });
    await flushPromises();
    expect(getLine).not.toHaveBeenCalled();
    expect(getStop).not.toHaveBeenCalled();
    expect(card.find('.transport-message').text()).toBe('Unknown timetable');
    expect(weekButtons(card)).toHaveLength(0);
  });

  it('shows the stop clicked last, this week, when an older answer arrives late', async () => {
    let answerFirst!: (answer: never) => void;
    getStop.mockImplementationOnce(() => new Promise((resolve) => (answerFirst = resolve)));
    const card = mountCard(stop);
    await weekButtons(card)[1].trigger('click');
    await card.setProps({ feature: { ...stop, navitia_id: 'stop_area:Mairie' } });
    await flushPromises();
    answerFirst(stopAnswer(['23:59']));
    await flushPromises();
    expect(getStop).toHaveBeenLastCalledWith(expect.objectContaining({ navitia_id: 'stop_area:Mairie', date: today }));
    expect(times(card)).toEqual(['06:05', '17:00']);
  });

  describe('of a line through several towns', () => {
    const stops = [
      'Gare (Annemasse)',
      'Romagny (Annemasse)',
      'Lycée (Annemasse)',
      'Centre (Bonne)',
      'Poste (Bonne)',
      'Église (Taninges)',
      'Praz (Taninges)',
      'Vallons (Sixt)',
      'Gare (Sixt)',
    ];
    const trip = (days: number[], hour: string, skipped: number[] = [], on_demand = false) => ({
      times: stops.map((_, index) => (skipped.includes(index) ? null : `${hour}:${10 + index}`)),
      days,
      on_demand,
    });
    const names = (card: Card) => card.findAll('.transport-trips tbody th').map((cell) => cell.text());

    beforeEach(() => {
      getLine.mockResolvedValue({
        ...week,
        line: { line_id: 'line:R74:Y02' },
        published: true,
        directions: [
          {
            direction: 'Gare (Sixt)',
            stops: stops.map((label) => ({ name: label.split(' (')[0], label })),
            trips: [trip([1, 2, 3, 4, 5], '08', [3]), trip([6], '09', [], true), trip([1, 2, 3, 4, 5], '17')],
          },
        ],
        next_date: null,
        associations: nothingLinked,
      } as never);
    });

    it('shows a stop per town, then all of them', async () => {
      const card = mountCard(line);
      await flushPromises();
      // the ends, and the stops with the most trips in between
      expect(names(card)).toEqual(['Annemasse Gare', 'Bonne Poste', 'Taninges Église', 'Sixt Gare']);
      const button = card.find('.transport-all-stops');
      expect(button.text()).toBe('Show the 9 stops');
      await button.trigger('click');
      expect(names(card)).toHaveLength(9 + 4);
      expect(names(card).slice(0, 5)).toEqual(['Annemasse', 'Gare', 'Romagny', 'Lycée', 'Bonne']);
    });

    it('shows the trips of a day alone', async () => {
      const card = mountCard(line);
      await flushPromises();
      expect(card.text()).toContain('booked beforehand');
      const days = card.findAll('.transport-day-filter button');
      expect(days.map((button) => button.text())).toEqual(['All', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
      expect(days[7].attributes('disabled')).toBeDefined();
      const first = () =>
        card
          .findAll('.transport-trips tbody tr')[0]
          .findAll('td')
          .map((cell) => cell.text());
      expect(first()).toEqual(['08:10', '17:10', '09:10']);
      await days[1].trigger('click');
      expect(first()).toEqual(['08:10', '17:10']);
      expect(card.text()).not.toContain('booked beforehand');
      await days[6].trigger('click');
      expect(first()).toEqual(['09:10']);
    });
  });

  it('shows the departures of a stop on a day alone', async () => {
    getStop.mockResolvedValue(
      stopAnswer([], {
        lines: [
          {
            code: 'Y02',
            direction: 'Gare Routière (Annemasse)',
            departures: [
              { time: '06:05', days: [1, 2], on_demand: false },
              { time: '09:00', days: [2], on_demand: false },
            ],
          },
        ],
      })
    );
    const card = mountCard(stop);
    await flushPromises();
    expect(card.find('.transport-departures-line').text()).toContain('Annemasse');
    expect(times(card)).toEqual(['06:05', '06:05', '09:00']);
    await card.findAll('.transport-day-filter button')[1].trigger('click');
    expect(times(card)).toEqual(['06:05']);
  });

  it('links to the network, to the page of the line, and to the sources', async () => {
    getLine.mockReturnValue(new Promise(() => {}));
    const card = mountCard({
      ...line,
      operator: 'Jacquet',
      website: 'https://cars.example/y02',
      network_website: 'https://cars.example/',
    });
    expect(card.find('h2').text()).toBe('Annemasse ↔ Sixt');
    expect(card.find('.transport-networks').text().replace(/\s+/g, ' ')).toBe('Cars Région Haute-Savoie · Jacquet');
    expect(card.findAll('.transport-networks a').map((link) => link.attributes('href'))).toEqual([
      'https://cars.example/',
    ]);
    expect(card.findAll('.transport-links a').map((link) => link.attributes('href'))).toEqual([
      'https://cars.example/y02',
      'https://www.navitia.io',
      'https://www.openstreetmap.org/relation/123',
    ]);
    // what is not a web address is no link
    await card.setProps({ feature: { ...line, website: 'javascript:alert(1)', navitia_id: undefined } });
    expect(card.findAll('.transport-links a').map((link) => link.attributes('href'))).toEqual([
      'https://www.openstreetmap.org/relation/123',
    ]);
  });

  it('shows what OpenStreetMap says of a line, and tells when it is gone', () => {
    getLine.mockReturnValue(new Promise(() => {}));
    const onClosed = vi.fn();
    const card = mountCard({ ...line, seasonal: 'winter', interval: '30' }, onClosed);
    const facts = card.find('.transport-facts').text();
    expect(facts).toContain('Winter only');
    expect(facts).toContain('30 min');
    expect(onClosed).not.toHaveBeenCalled();
    card.unmount();
    expect(onClosed).toHaveBeenCalledOnce();
  });
});
