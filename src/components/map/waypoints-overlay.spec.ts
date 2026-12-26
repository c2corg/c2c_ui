import { afterEach, describe, expect, it } from 'vitest';

import {
  defaultWaypointsOverlay,
  documentOverlayScope,
  listOverlayScope,
  overlayWaypoints,
  storedWaypointsOverlay,
  storeWaypointsOverlay,
  WAYPOINTS_LIMIT,
  WAYPOINTS_MIN_ZOOM,
  waypointsZoomedIn,
} from './waypoints-overlay';

describe('the scope of a map', () => {
  it('is the type of the document of the page', () => {
    expect(documentOverlayScope('r')).toBe('route');
    expect(documentOverlayScope('w')).toBe('waypoint');
    expect(documentOverlayScope('o')).toBe('outing');
    for (const type of ['c', 'b', 'x', 'a', 'u', 'i', undefined]) expect(documentOverlayScope(type)).toBe('document');
  });

  it('is the type of the documents of a list', () => {
    expect(listOverlayScope('outing')).toBe('list-outing');
    expect(listOverlayScope('waypoint')).toBe('list-waypoint');
  });
});

describe('the state of the overlay', () => {
  afterEach(() => window.localStorage.removeItem('DocumentMap.preferences'));

  it('is on by default on /map, the pages of the waypoints and the form of a new one only', () => {
    expect(defaultWaypointsOverlay('map')).toBe(true);
    expect(defaultWaypointsOverlay('waypoint-add')).toBe(true);
    expect(defaultWaypointsOverlay('waypoint')).toBe(true);
    expect(defaultWaypointsOverlay('route')).toBe(false);
    expect(defaultWaypointsOverlay('outing')).toBe(false);
    expect(defaultWaypointsOverlay('document')).toBe(false);
    expect(defaultWaypointsOverlay('list-route')).toBe(false);
    expect(storedWaypointsOverlay('waypoint')).toBe(true);
    expect(storedWaypointsOverlay('list-waypoint')).toBe(false);
  });

  it('is off by default on the maps that are not those of a document, each keeping its own', () => {
    const scopes = [
      'yeti',
      'editor',
      'partner-outings',
      'itinevert',
      'trip-planner',
      'nearby-stops',
      'outing-statistics',
    ] as const;
    for (const scope of scopes) {
      expect(defaultWaypointsOverlay(scope)).toBe(false);
      expect(storedWaypointsOverlay(scope)).toBe(false);
    }
    storeWaypointsOverlay('yeti', true);
    expect(storedWaypointsOverlay('yeti')).toBe(true);
    for (const scope of scopes.filter((scope) => scope !== 'yeti')) expect(storedWaypointsOverlay(scope)).toBe(false);
    expect(storedWaypointsOverlay('document')).toBe(false);
  });

  it('is kept for each type of page, with the other map preferences', () => {
    storeWaypointsOverlay('waypoint', false);
    storeWaypointsOverlay('list-outing', true);

    expect(storedWaypointsOverlay('waypoint')).toBe(false);
    expect(storedWaypointsOverlay('list-outing')).toBe(true);
    // the other types of pages keep their default
    expect(storedWaypointsOverlay('map')).toBe(true);
    expect(storedWaypointsOverlay('list-route')).toBe(false);
    expect(JSON.parse(window.localStorage.getItem('DocumentMap.preferences')!)).toEqual({
      'waypointsOverlay.waypoint': false,
      'waypointsOverlay.list-outing': true,
    });
  });

  it('reads what another tab stored, and ignores a value that is not a boolean', () => {
    expect(storedWaypointsOverlay('outing')).toBe(false);
    window.localStorage.setItem('DocumentMap.preferences', JSON.stringify({ 'waypointsOverlay.outing': true }));
    expect(storedWaypointsOverlay('outing')).toBe(true);
    window.localStorage.setItem('DocumentMap.preferences', JSON.stringify({ 'waypointsOverlay.waypoint': 'no' }));
    expect(storedWaypointsOverlay('waypoint')).toBe(true);
  });
});

describe('the waypoints of the overlay', () => {
  it('are shown from the zoom of /map, at most as many as there', () => {
    expect(WAYPOINTS_MIN_ZOOM).toBe(11);
    expect(WAYPOINTS_LIMIT).toBe(500);
    // the zoom of MapLibre is the one of OpenLayers minus one
    expect(waypointsZoomedIn(null)).toBe(false);
    expect(waypointsZoomedIn(9.4)).toBe(false);
    expect(waypointsZoomedIn(9.5)).toBe(true);
    expect(waypointsZoomedIn(12)).toBe(true);
  });

  it('are not those the map already draws, nor the virtual ones', () => {
    const waypoints = [
      { document_id: 1, type: 'w', waypoint_type: 'summit' },
      { document_id: 2, type: 'w', waypoint_type: 'hut' },
      { document_id: 3, type: 'w', waypoint_type: 'virtual' },
      { document_id: 4, type: 'w', waypoint_type: 'access' },
    ];
    expect(overlayWaypoints(waypoints, [2, 10]).map((waypoint) => waypoint.document_id)).toEqual([1, 4]);
    expect(overlayWaypoints(waypoints, new Set([1, 4])).map((waypoint) => waypoint.document_id)).toEqual([2]);
  });
});
