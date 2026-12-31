// The times of the track of an outing at its main points (track-times.ts), labelled on the map
import type { Geometry } from 'geojson';
import { type Map as MapLibreMap, Marker } from 'maplibre-gl';

import { trackTimeElement, trackTimePoints } from './track-times';

import './track-times.css';

import { useGlobalProperties } from '@/js/composables/global-properties';
import { emitMapTrackCursor } from '@/js/composables/map-track-cursor';
import { lineCoordinates } from '@/js/geo/geometry';
import { toLonLat } from '@/js/geo/projection';
import { dayIn, formatTimeOfDay, timeZoneOf } from '@/js/time-zone';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

export function useTrackTimeMarkers(getMap: () => MapLibreMap | null) {
  const { $gettext, $language } = useGlobalProperties();
  let markers: Marker[] = [];
  // the track and language of the labels drawn: drawn again only when they change
  let drawn = '';

  function remove() {
    markers.forEach((marker) => marker.remove());
    markers = [];
  }

  const closeCallouts = () => markers.forEach((marker) => marker.getElement().classList.remove('is-open'));

  // the labels of this outing, none without one
  async function draw(outing: C2cDocument | null) {
    const map = getMap();
    const key = outing ? `${outing.geometry!.geom_detail}|${$language.current}` : '';
    if (!map || key === drawn) return;
    drawn = key;
    remove();
    if (!outing) return;
    let lines: number[][][];
    try {
      lines = lineCoordinates(JSON.parse(outing.geometry!.geom_detail!) as Geometry);
    } catch {
      return;
    }
    const points = trackTimePoints(lines);
    if (!points.length) return;
    // the times of day of the place, as the elevation profile
    const timeZone = await timeZoneOf(outing.geometry!.geom);
    if (getMap() !== map || key !== drawn) return;
    const language = $language.current ?? 'en';
    const start = points[0].visits[0].arrival;
    const startDay = Date.parse(dayIn(new Date(start * 1000), timeZone));
    const texts = {
      // after the first day, the day of the track: +1
      time: (seconds: number) => {
        const date = new Date(seconds * 1000);
        const days = Math.round((Date.parse(dayIn(date, timeZone)) - startDay) / 86400000);
        return formatTimeOfDay(date, language, timeZone) + (days > 0 ? ` +${days}` : '');
      },
      departure: $gettext('Departure').trim(),
      arrival: $gettext('Arrival').trim(),
      high: $gettext('High point', 'Track times'),
      low: $gettext('Low point', 'Track times'),
      elevation: $gettext('Elevation'),
      duration: $gettext('Duration'),
    };
    markers = points.map((point) => {
      const element = trackTimeElement(point, start, texts);
      const visit = point.visits[0];
      // hovered: the profile shows the point (by its time: a place passed twice has another one)
      element.addEventListener('mouseenter', () =>
        emitMapTrackCursor({ coord: point.coordinate, time: visit.departure })
      );
      element.addEventListener('mouseleave', () => emitMapTrackCursor(null));
      // clicked: its callout stays open, until another click
      element.addEventListener('click', (event) => {
        event.stopPropagation();
        const open = !element.classList.contains('is-open');
        closeCallouts();
        element.classList.toggle('is-open', open);
      });
      // the dot on the point, as the circle of a waypoint
      return new Marker({ element, anchor: 'bottom', offset: [0, 4], subpixelPositioning: true })
        .setLngLat(toLonLat(point.coordinate) as [number, number])
        .addTo(map);
    });
  }

  return { draw, remove, closeCallouts };
}
