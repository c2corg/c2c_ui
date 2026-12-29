/**
 * The journeys of the check of a route (/itinevert/check), to show them: their steps in the card of the route, their
 * lines and times on the map of the listing (drawn as the journeys of the trip planner of a route, PlanATripSection).
 */
import start from '@/assets/img/boxes/geoloc-2.svg';
import { fromLonLat } from '@/js/geo/projection';
import { formatMinutes, type CheckAnswer, type CheckedJourney, type JourneySection } from '@/js/itinevert-search';

/** A step of a journey: a walk, or a line taken from a stop to another */
export type JourneyStep =
  | { kind: 'walk'; minutes: number }
  | {
      kind: 'line';
      /** The code of the line, else its mode (TER, Bus...) */
      label: string;
      mode: string | null;
      /** Hexadecimal, with # */
      color: string;
      textColor: string;
      departure: number;
      arrival: number;
      from: string | null;
      to: string | null;
      direction: string | null;
    };

const WALK_COLOR = '00008B';
const DEFAULT_LINE_COLOR = '808080';

const isLine = (section: JourneySection) =>
  section.type === 'public_transport' || section.type === 'on_demand_transport';

/** The colour of the line: grey for none or white (unseen on the map) */
function lineColor(section: JourneySection): string {
  if (!isLine(section)) {
    return WALK_COLOR;
  }
  const color = section.color?.toUpperCase();
  return !color || color === 'FFFFFF' ? DEFAULT_LINE_COLOR : color;
}

const lineLabel = (section: JourneySection) =>
  section.line ?? section.commercial_mode ?? section.physical_mode ?? section.network ?? '?';

/**
 * The steps of a journey, from the address to the access of the route (`walkAfter`: the walk from the stop to the
 * access waypoint, in the times of the check but not in the journey of Navitia) or back (`walkBefore`).
 */
export function journeySteps(
  journey: CheckedJourney,
  { walkBefore = 0, walkAfter = 0 }: { walkBefore?: number; walkAfter?: number } = {}
): JourneyStep[] {
  const steps: JourneyStep[] = [];
  const walk = (minutes: number) => {
    if (minutes <= 0) {
      return;
    }
    const last = steps[steps.length - 1];
    // the walks in a row (a walk then a transfer): one step
    if (last?.kind === 'walk') {
      last.minutes += minutes;
    } else {
      steps.push({ kind: 'walk', minutes });
    }
  };
  walk(walkBefore);
  for (const section of journey.sections ?? []) {
    if (isLine(section)) {
      steps.push({
        kind: 'line',
        label: lineLabel(section),
        mode: section.commercial_mode ?? section.physical_mode,
        color: `#${lineColor(section)}`,
        textColor: section.text_color && section.color ? `#${section.text_color}` : '#FFFFFF',
        departure: section.departure,
        arrival: section.arrival,
        from: section.from_name,
        to: section.to_name,
        direction: section.direction,
      });
    } else {
      walk(section.arrival - section.departure);
    }
  }
  walk(walkAfter);
  return steps;
}

/** The steps of the outbound and of the return of a check, the walk to and from the access waypoint included */
export function checkSteps(check: CheckAnswer) {
  return {
    outbound:
      check.outbound?.sections?.length && check.arrival !== null
        ? journeySteps(check.outbound, { walkAfter: check.arrival - check.outbound.arrival })
        : null,
    return:
      check.return?.sections?.length && check.departure !== null
        ? journeySteps(check.return, { walkBefore: check.return.departure - check.departure })
        : null,
  };
}

// the documents of the map (map-documents.ts) are in Web Mercator, with an elevation and a time
const mercator = ([lon, lat]: number[]) => [...fromLonLat([lon, lat]), 0, 0];

// a point as the ones of the documents: without the elevation and the time of a track
const point = (id: string, type: 'start' | 'p', [lon, lat]: number[], properties: Record<string, unknown>) => ({
  document_id: id,
  type,
  geometry: { version: 1, geom: JSON.stringify({ type: 'Point', coordinates: fromLonLat([lon, lat]) }) },
  properties: { nonInteractive: true, ...properties },
});

/** A stop of a journey shown on the map, with its time (and the line taken there) */
type Stop = { id: string; at: number[]; name: string };

function journeyDocuments(journey: CheckedJourney, prefix: string, isReturn: boolean) {
  const lines: Record<string, unknown>[] = [];
  const stops: Stop[] = [];
  // where a line is left: a point without a label, as in the trip planner of a route
  const alights: Record<string, unknown>[] = [];
  const sections = (journey.sections ?? []).filter((section) => section.coordinates.length > 1);
  sections.forEach((section, index) => {
    const line = isLine(section);
    lines.push({
      document_id: `${prefix}-section-${index}`,
      type: 'r',
      geometry: {
        version: 1,
        geom: null,
        geom_detail: JSON.stringify({ type: 'LineString', coordinates: section.coordinates.map(mercator) }),
      },
      properties: {
        name: line ? lineLabel(section) : undefined,
        color: lineColor(section),
        isWalking: !line,
        nonInteractive: true,
      },
    });
    if (line) {
      // where the line is taken: its time, permanently on the map
      stops.push({
        id: `${prefix}-board-${index}`,
        at: section.coordinates[0],
        name: `${formatMinutes(section.departure)} ${lineLabel(section)}`,
      });
      alights.push(
        point(`${prefix}-alight-${index}`, 'p', section.coordinates[section.coordinates.length - 1], STOP_STYLE)
      );
    }
  });
  const last = sections[sections.length - 1];
  if (last && !isReturn) {
    // the arrival at the stop of the access
    stops.push({
      id: `${prefix}-end`,
      at: last.coordinates[last.coordinates.length - 1],
      name: formatMinutes(last.arrival),
    });
  }
  return { lines, stops, alights };
}

// the stops as in the trip planner of a route: white, a black border
const STOP_STYLE = { color: '#FFFFFF', border_color: '#000000', radius: 5 };

// about 150 m: the labels of two stops closer than that would be written over each other
const NEAR = 0.0015;

/** The stops close to each other as one, their times in one label: the arrival and the departure of the return */
function mergedStops(stops: Stop[]): Stop[] {
  const merged: Stop[] = [];
  for (const stop of stops) {
    const near = merged.find(
      ({ at: [lon, lat] }) =>
        Math.abs(stop.at[0] - lon) * Math.cos((lat * Math.PI) / 180) < NEAR && Math.abs(stop.at[1] - lat) < NEAR
    );
    if (near) {
      near.name = `${near.name} · ${stop.name}`;
    } else {
      merged.push({ ...stop });
    }
  }
  return merged;
}

/** The journeys of a check as documents of the map: their lines, the address, the times where a line is taken */
export function checkDocuments(check: CheckAnswer | null): Record<string, unknown>[] {
  if (!check?.outbound?.sections?.length) {
    return [];
  }
  const outbound = journeyDocuments(check.outbound, 'itinevert-outbound', false);
  const back = check.return
    ? journeyDocuments(check.return, 'itinevert-return', true)
    : { lines: [], stops: [], alights: [] };
  const stops = mergedStops([...outbound.stops, ...back.stops]).map(({ id, at, name }) =>
    point(id, 'p', at, { name, alwaysLabel: true, ...STOP_STYLE })
  );
  return [
    ...outbound.lines,
    ...back.lines,
    ...outbound.alights,
    ...back.alights,
    // the labelled ones last: drawn above the others
    ...stops,
    // the address: its time is the one of the card, and a label there would cover the one of the first stop, near it
    point('itinevert-address', 'start', [check.lon, check.lat], {
      name: formatMinutes(check.outbound.departure),
      color: '#4CAF50',
      radius: 12,
      image_url: start,
    }),
  ];
}

/** The extent of the journeys of a check, [west, south, east, north] (WGS84), null without sections */
export function checkExtent(check: CheckAnswer | null): number[] | null {
  const points = [check?.outbound, check?.return]
    .flatMap((journey) => journey?.sections ?? [])
    .flatMap((section) => section.coordinates);
  if (!check || !points.length) {
    return null;
  }
  points.push([check.lon, check.lat]);
  const lons = points.map(([lon]) => lon);
  const lats = points.map(([, lat]) => lat);
  return [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
}
