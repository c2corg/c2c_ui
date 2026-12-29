import { describe, expect, it, vi } from 'vitest';

vi.mock('@/assets/img/boxes/geoloc-2.svg', () => ({ default: 'start.svg' }));

const { checkDocuments, checkExtent, checkSteps, journeySteps } = await import('./itinevert-journey');

import type { CheckAnswer, CheckedJourney, JourneySection } from './itinevert-search';

const section = (more: Partial<JourneySection>): JourneySection => ({
  type: 'street_network',
  mode: 'walking',
  departure: 450,
  arrival: 456,
  from_name: null,
  to_name: null,
  line: null,
  commercial_mode: null,
  physical_mode: null,
  network: null,
  direction: null,
  color: null,
  text_color: null,
  coordinates: [
    [5.72, 45.18],
    [5.71, 45.19],
  ],
  ...more,
});

const train = section({
  type: 'public_transport',
  mode: null,
  departure: 460,
  arrival: 507,
  from_name: 'Gare de Grenoble',
  to_name: 'Arret',
  line: 'C',
  commercial_mode: 'TER',
  direction: 'Chambéry',
  color: '0055A4',
  text_color: 'FFFFFF',
  coordinates: [
    [5.71, 45.19],
    [5.7, 45.6],
  ],
});

const outbound: CheckedJourney = { departure: 450, arrival: 507, transfers: 0, sections: [section({}), train] };

const check: CheckAnswer = {
  lon: 5.72,
  lat: 45.18,
  date: '2026-12-05',
  waypoint: 2,
  return_waypoint: 2,
  arrival: 515,
  departure: 1067,
  time_on_site: 552,
  outbound,
  return: {
    departure: 1075,
    arrival: 1140,
    transfers: 0,
    sections: [{ ...train, departure: 1075, arrival: 1130, coordinates: [...train.coordinates].reverse() }],
  },
};

describe('journeySteps', () => {
  it('gives the walks and the lines, the walk to the access waypoint at the end', () => {
    expect(journeySteps(outbound, { walkAfter: 8 })).toEqual([
      { kind: 'walk', minutes: 6 },
      {
        kind: 'line',
        label: 'C',
        mode: 'TER',
        color: '#0055A4',
        textColor: '#FFFFFF',
        departure: 460,
        arrival: 507,
        from: 'Gare de Grenoble',
        to: 'Arret',
        direction: 'Chambéry',
      },
      { kind: 'walk', minutes: 8 },
    ]);
  });

  it('makes one step of walks in a row, and names a line without code by its mode', () => {
    const steps = journeySteps({
      ...outbound,
      sections: [section({}), section({ type: 'transfer', departure: 456, arrival: 459 }), { ...train, line: null }],
    });
    expect(steps[0]).toEqual({ kind: 'walk', minutes: 9 });
    expect(steps[1]).toMatchObject({ label: 'TER' });
  });

  it('draws a white line in grey', () => {
    const [step] = journeySteps({ ...outbound, sections: [{ ...train, color: 'ffffff' }] });
    expect(step).toMatchObject({ color: '#808080' });
  });
});

describe('checkSteps', () => {
  it('gives the outbound and the return, the walks of the access included', () => {
    const steps = checkSteps(check);
    expect(steps.outbound?.at(-1)).toEqual({ kind: 'walk', minutes: 8 });
    expect(steps.return?.[0]).toEqual({ kind: 'walk', minutes: 8 });
  });

  it('gives nothing for an API without the sections', () => {
    const withoutSections = { departure: outbound.departure, arrival: outbound.arrival, transfers: 0 };
    expect(checkSteps({ ...check, outbound: withoutSections, return: null })).toEqual({
      outbound: null,
      return: null,
    });
  });
});

describe('checkDocuments', () => {
  it('draws the lines, the address and the times where a line is taken', () => {
    type Drawn = { document_id: string; type: string; properties: { name?: string; alwaysLabel?: boolean } };
    const documents = checkDocuments(check) as Drawn[];
    const labels = documents
      .filter((document) => document.properties.alwaysLabel)
      .map(({ properties }) => properties.name);
    // the boarding of the outbound; its arrival and the boarding of the return, at the same stop, in one label
    expect(labels).toEqual(['07:40 C', '08:27 · 17:55 C']);
    // the address: its icon, without a label over the one of the first stop
    expect(documents.find((document) => document.type === 'start')?.properties.alwaysLabel).toBeUndefined();
    expect(documents.filter((document) => document.type === 'r')).toHaveLength(3);
    // where a line is left too, without a label, as in the trip planner of a route
    expect(
      documents
        .filter((document) => document.type === 'p' && !document.properties.alwaysLabel)
        .map((d) => d.document_id)
    ).toEqual(['itinevert-outbound-alight-1', 'itinevert-return-alight-0']);
  });

  it('draws nothing without a journey', () => {
    expect(checkDocuments(null)).toEqual([]);
    expect(checkDocuments({ ...check, outbound: null })).toEqual([]);
  });
});

describe('checkExtent', () => {
  it('covers the journeys and the address', () => {
    expect(checkExtent(check)).toEqual([5.7, 45.18, 5.72, 45.6]);
    expect(checkExtent(null)).toBeNull();
  });
});
