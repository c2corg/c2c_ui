import { describe, expect, it } from 'vitest';

import {
  checkOfTrip,
  navitiaDateTime,
  navitiaJourney,
  parseTripQuery,
  timeInputValue,
  tripQueryValue,
  TRIP_STATE_KEY,
} from './trip-prefill';

import type { CheckAnswer } from '@/js/itinevert-search';

describe('trip-prefill', () => {
  it('writes and reads the trip of the url, the position rounded', () => {
    const value = tripQueryValue({ lon: 5.72456, lat: 45.18712, date: '2026-12-05', time: 7 * 60 + 5, waypoint: 42 });
    expect(value).toBe('5.725,45.187,2026-12-05,0705,42');
    expect(parseTripQuery(value)).toEqual({ lon: 5.725, lat: 45.187, date: '2026-12-05', time: 425, waypoint: 42 });
  });

  it('keeps a departure after the midnight in the day', () => {
    expect(tripQueryValue({ lon: 5, lat: 45, date: '2026-12-05', time: 25 * 60, waypoint: 1 })).toBe(
      '5.000,45.000,2026-12-05,2359,1'
    );
  });

  it('refuses an invalid trip', () => {
    expect(parseTripQuery(undefined)).toBeNull();
    expect(parseTripQuery('5,45,2026-12-05,2460,1')).toBeNull();
    expect(parseTripQuery('200,45,2026-12-05,0700,1')).toBeNull();
    expect(parseTripQuery('5,45,2026-12-05,0700')).toBeNull();
  });

  it('gives the value of a time input', () => {
    expect(timeInputValue(7 * 60 + 5)).toBe('07:05');
  });

  it('writes the times as Navitia, the next day after midnight', () => {
    expect(navitiaDateTime('2026-12-31', 7 * 60 + 5)).toBe('20261231T070500');
    expect(navitiaDateTime('2026-12-31', 24 * 60 + 30)).toBe('20270101T003000');
  });

  const check = {
    lon: 5.725,
    lat: 45.187,
    date: '2026-12-05',
    waypoint: 42,
    return_waypoint: 42,
    arrival: 515,
    departure: 1067,
    time_on_site: 552,
    outbound: {
      departure: 450,
      arrival: 507,
      transfers: 0,
      sections: [
        {
          type: 'public_transport',
          mode: null,
          departure: 460,
          arrival: 507,
          from_name: 'Gare de Grenoble',
          to_name: 'Arret',
          line: 'C',
          commercial_mode: 'TER',
          physical_mode: null,
          network: null,
          direction: 'Chambéry',
          color: '0055A4',
          text_color: 'FFFFFF',
          coordinates: [
            [5.71, 45.19],
            [5.7, 45.6],
          ],
        },
      ],
    },
    return: null,
  } satisfies CheckAnswer;

  it('gives the journeys of a check as the trip planner reads those of Navitia', () => {
    expect(navitiaJourney(check.date, check.outbound)).toEqual({
      departure_date_time: '20261205T073000',
      arrival_date_time: '20261205T082700',
      duration: 57 * 60,
      nb_transfers: 0,
      sections: [
        {
          type: 'public_transport',
          mode: undefined,
          duration: 47 * 60,
          departure_date_time: '20261205T074000',
          arrival_date_time: '20261205T082700',
          from: { name: 'Gare de Grenoble' },
          to: { name: 'Arret' },
          display_informations: { code: 'C', color: '0055A4', commercial_mode: 'TER', direction: 'Chambéry' },
          geojson: { coordinates: check.outbound.sections[0].coordinates },
        },
      ],
    });
  });

  it('takes the check of the navigation for its trip only', () => {
    const trip = parseTripQuery('5.725,45.187,2026-12-05,0730,42');
    expect(checkOfTrip({ [TRIP_STATE_KEY]: check }, trip)).toBe(check);
    // another access, another date, no state, no sections: computed again
    expect(checkOfTrip({ [TRIP_STATE_KEY]: { ...check, waypoint: 1 } }, trip)).toBeNull();
    expect(checkOfTrip({ [TRIP_STATE_KEY]: { ...check, date: '2026-12-06' } }, trip)).toBeNull();
    expect(checkOfTrip(null, trip)).toBeNull();
    expect(
      checkOfTrip({ [TRIP_STATE_KEY]: { ...check, outbound: { ...check.outbound, sections: [] } } }, trip)
    ).toBeNull();
  });
});
