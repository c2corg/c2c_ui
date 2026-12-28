import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import TransportInformation from './TransportInformation.vue';
import type { TransportFeature } from './transport';

import { HttpError } from '@/js/apis/http';
import transportService from '@/js/apis/transport-service';
import { addDays, isoDate } from '@/js/transport-utils';

vi.mock('@/js/apis/transport-service', () => ({
  default: { getStopSchedules: vi.fn(), getLineSchedules: vi.fn() },
}));
const getStop = vi.mocked(transportService.getStopSchedules);
const getLine = vi.mocked(transportService.getLineSchedules);

const today = isoDate(new Date());

const mountCard = (feature: TransportFeature, onClosed = () => {}) =>
  mount(TransportInformation, {
    props: { feature, onClosed },
    global: {
      config: { globalProperties: { $gettext: (text: string) => text, $language: { current: 'en' } } as never },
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
  waypoints: [{ document_id: 11, title: 'Parking du lac', distance: 0.4 }],
  waypoint_ids: [11, 12, 13],
  routes: [{ document_id: 22, title: 'Tour du lac' }],
  outings: [{ document_id: 33, title: 'Tour du lac en hiver', date_end: '2026-01-02' }],
};
const stopAnswer = (departures: string[], extra: object = {}) =>
  ({
    date: today,
    lines: [
      { route_id: 'r', code: 'Y02', color: 'AFCA0B', mode: 'Coach', direction: 'Annemasse', departures, on_demand: [] },
    ],
    published: true,
    next_date: null,
    associations: nothingLinked,
    ...extra,
  }) as never;

type Card = ReturnType<typeof mountCard>;
const times = (card: Card) => card.findAll('.transport-time').map((time) => time.text());
const dayButtons = (card: Card) => card.findAll('.transport-day button');

describe('TransportInformation', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    getStop.mockResolvedValue(stopAnswer(['06:05', '17:00']));
  });

  it('shows the departures of the stop today', async () => {
    const card = mountCard(stop);
    await flushPromises();
    expect(getStop).toHaveBeenCalledWith({
      date: today,
      navitia_id: 'stop_area:R74:1141485',
      lang: 'en',
    });
    expect(card.find('h2').text()).toBe('Gare Routière');
    expect(card.find('.transport-departures .transport-badge').attributes('style')).toContain('rgb(175, 202, 11)');
    expect(card.find('.transport-departures img').attributes('src')).toContain('bus');
    expect(times(card)).toEqual(['06:05', '17:00']);
    expect(card.text()).not.toContain('booked beforehand');
  });

  it('moves from a day to the next, and not before today', async () => {
    const card = mountCard(stop);
    await flushPromises();
    expect(dayButtons(card)[0].attributes('disabled')).toBeDefined();
    await dayButtons(card)[1].trigger('click');
    await flushPromises();
    expect(getStop).toHaveBeenLastCalledWith(expect.objectContaining({ date: addDays(today, 1) }));
    expect(dayButtons(card)[0].attributes('disabled')).toBeUndefined();
  });

  it('says when nothing runs, and searches the next day of service only when asked', async () => {
    getStop.mockResolvedValueOnce(stopAnswer([]));
    getStop.mockResolvedValueOnce(stopAnswer([], { next_date: addDays(today, 5) }));
    const card = mountCard(stop);
    await flushPromises();
    expect(card.find('.transport-message').text()).toContain('No service this day.');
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

  it('does not take a day without timetable yet for a day without service', async () => {
    getStop.mockResolvedValue(stopAnswer([], { published: false, lines: [] }));
    const card = mountCard(stop);
    await flushPromises();
    expect(card.find('.transport-message').text()).toBe('Unknown timetable');
    // nothing to search either
    expect(card.find('.transport-next').exists()).toBe(false);
    expect(dayButtons(card)).toHaveLength(2);
  });

  it('shows the timetable of a line, stop by stop, and its trips on demand', async () => {
    getLine.mockResolvedValue({
      line: { line_id: 'line:R74:Y02', code: 'Y02', name: 'Annemasse - Sixt', network: 'Haute-Savoie', mode: 'Coach' },
      published: true,
      directions: [
        {
          direction: 'Sixt',
          stops: [{ name: 'Annemasse' }, { name: 'Sixt' }],
          trips: [
            { times: ['06:05', '07:45'], on_demand: false },
            { times: ['17:05', null], on_demand: true },
          ],
        },
      ],
      next_date: null,
      associations: nothingLinked,
    } as never);
    const card = mountCard(line);
    await flushPromises();
    expect(getLine).toHaveBeenCalledWith({ navitia_id: 'line:R74:Y02', date: today, lang: 'en' });
    // the line of Navitia, as it may not be the one of the map
    expect(card.findAll('.transport-source').at(-1)!.text()).toContain('Haute-Savoie · Y02 · Annemasse - Sixt');
    expect(
      card.findAll('.transport-trips tbody tr').map((row) => row.findAll('th, td').map((cell) => cell.text()))
    ).toEqual([
      ['Annemasse', '06:05', '17:05'],
      ['Sixt', '07:45', ''],
    ]);
    expect(card.findAll('.transport-trips thead td').map((cell) => cell.text())).toEqual(['', '', 'On demand']);
    expect(card.text()).toContain('booked beforehand');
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
    expect(card.find('.transport-schedule').text()).toBe('Unknown timetable');
    expect(dayButtons(card)).toHaveLength(0);
  });

  it('shows the stop clicked last, today, when an older answer arrives late', async () => {
    let answerFirst!: (answer: never) => void;
    getStop.mockImplementationOnce(() => new Promise((resolve) => (answerFirst = resolve)));
    const card = mountCard(stop);
    await dayButtons(card)[1].trigger('click');
    await card.setProps({ feature: { ...stop, navitia_id: 'stop_area:Mairie' } });
    await flushPromises();
    answerFirst(stopAnswer(['23:59']));
    await flushPromises();
    expect(getStop).toHaveBeenLastCalledWith(expect.objectContaining({ navitia_id: 'stop_area:Mairie', date: today }));
    expect(times(card)).toEqual(['06:05', '17:00']);
  });

  it('shows what OpenStreetMap says of a line, and tells when it is gone', () => {
    getLine.mockReturnValue(new Promise(() => {}));
    const onClosed = vi.fn();
    const card = mountCard({ ...line, seasonal: 'winter', interval: '30' }, onClosed);
    const facts = card.find('.transport-facts').text();
    expect(facts).toContain('Cars Région Haute-Savoie');
    expect(facts).toContain('Winter only');
    expect(facts).toContain('30 min');
    expect(card.find('a[href="https://www.openstreetmap.org/relation/123"]').exists()).toBe(true);
    expect(onClosed).not.toHaveBeenCalled();
    card.unmount();
    expect(onClosed).toHaveBeenCalledOnce();
  });
});
