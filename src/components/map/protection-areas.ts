// The sensitive areas of Biodiv'Sports on a map: loaded around the view, drawn in the 'protection' source, and those the
// document of the page crosses told to the page, for its warning
import type { Feature, Geometry } from 'geojson';
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';

import { biodivKind, biodivStatus, isAerialArea, isAerialRule, isLargeArea, type BiodivRule } from './biodiv-areas';
import { contains, geometryExtent, intersects } from './map-extent';
import { PROTECTION_AREAS_MIN_ZOOM, swissExtent } from './map-layers';
import {
  crossedAreas,
  documentFlights,
  documentPoints,
  documentTrack,
  pointsDistance,
  segmentCrossedAreas,
  trackRelation,
  type AreaRelation,
  type CrossedArea,
} from './protection-crossing';

import biodivSportsService from '@/js/apis/biodivsports-service';
import respecterCestProtegerService from '@/js/apis/respectercestproteger-service';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { type Extent, extentToLonLat, fromLonLat } from '@/js/geo/projection';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

// an area of BiodivSports
export type BiodivResult = {
  id: number;
  name: string;
  description: string;
  info_url: string;
  kml_url: string;
  // who to ask about the area: a fragment of HTML
  contact?: string;
  period: boolean[];
  geometry: Geometry;
  // the ids of the practices concerned (3: Aerial), the height of the area above the ground for flying, in metres,
  // and its regulations
  practices?: number[];
  elevation?: number | null;
  rules?: BiodivRule[];
};

// the feature drawn for an area, with what its card says (biodivData)
export function biodivFeature(result: BiodivResult): Feature {
  const kind = biodivKind(result.name);
  const status = biodivStatus(kind, result.rules);
  return {
    type: 'Feature',
    geometry: result.geometry,
    properties: {
      // drawn with a thicker dark outline
      aerial: isAerialArea(result.practices),
      // a lighter fill: it would cover the whole massif
      large: isLargeArea(result.geometry),
      // its colour: regulated or recommended
      status,
      biodivData: JSON.stringify({
        source: 'biodivsports',
        title: result.name,
        kind,
        status,
        description: result.description,
        infoUrl: result.info_url,
        kmlUrl: result.kml_url,
        contact: result.contact,
        period: result.period,
        practices: result.practices ?? [],
        elevation: result.elevation ?? null,
        rules: result.rules ?? [],
      }),
    },
  };
}

// the areas that the document really crosses (its track, or its points); without a located document, those of the view
// (longitude, latitude). `flying`: the page of a flight, told about the areas for flights
export function areasCrossed(
  results: BiodivResult[],
  located: C2cDocument | undefined,
  view: Extent,
  flying: boolean
): CrossedArea[] {
  const points = documentPoints(located);
  const aerial = (result: BiodivResult) =>
    isAerialArea(result.practices) || !!result.rules?.some((rule) => isAerialRule(rule));
  const track = documentTrack(located);
  // the point of a waypoint, an image or an incident tells how far the area is, not those around a route
  const place = !!located && !['r', 'o'].includes(located.type as string);
  const relations = new Map<BiodivResult, AreaRelation>();
  if (track) {
    for (const result of results) {
      const relation = trackRelation(result.geometry, track);
      if (relation) relations.set(result, relation);
    }
  }
  let crossed = track
    ? [...relations.keys()]
    : points.length
      ? crossedAreas(results, points)
      : results.filter((result) => intersects(geometryExtent(result.geometry), view));
  // the areas for flights that a flight without track passes over, between its take-off and its landing
  if (flying && points.length) {
    const flown = segmentCrossedAreas(results.filter(aerial), documentFlights(located));
    crossed = results.filter((result) => crossed.includes(result) || flown.includes(result));
  }
  return crossed.map((result) => ({
    id: result.id,
    title: result.name,
    kind: biodivKind(result.name),
    infoUrl: result.info_url || null,
    description: result.description || null,
    period: result.period ?? null,
    rules: result.rules ?? [],
    aerial: flying && aerial(result),
    ...(relations.get(result) ?? {
      crossed: null,
      distance: place && points.length ? pointsDistance(result.geometry, points) : null,
    }),
  }));
}

// the extent (EPSG:3857) of points in longitude and latitude, widened by about 300 m
function pointsExtent(points: number[][]): Extent {
  const lons = points.map(([lon]) => lon!);
  const lats = points.map(([, lat]) => lat!);
  const [west, south] = fromLonLat([Math.min(...lons) - 0.004, Math.min(...lats) - 0.003]);
  const [east, north] = fromLonLat([Math.max(...lons) + 0.004, Math.max(...lats) + 0.003]);
  return [west!, south!, east!, north!];
}

export function useProtectionAreas(options: {
  map: () => MapLibreMap | null;
  online: () => boolean;
  // the areas are shown
  visible: () => boolean;
  // the page is warned about those the document crosses, even hidden
  check: () => boolean;
  documents: () => C2cDocument[] | null | undefined;
  activities: () => string[] | null;
  // the extent of the view, in EPSG:3857
  view: () => Extent;
  // there are areas in the view
  onFound: () => void;
  onCrossed: (areas: CrossedArea[]) => void;
}) {
  const { $language } = useGlobalProperties();

  // the page is told once about protection areas in the view: by the Swiss check of the first view, or by the first
  // biodiv-sports load that answers (after a failed load, the view of the next one is checked)
  let notified = false;
  let swissChecked = false;
  let biodivChecked = false;
  // the extents (EPSG:3857) of the biodiv-sports areas loaded, or being loaded, and the areas, by id
  const loadedExtents: Extent[] = [];
  const areas = new Map<number, Feature>();

  function notify() {
    if (!notified) {
      notified = true;
      options.onFound();
    }
  }

  // the areas of the view and half a view around it: small moves and zooming in reuse them
  function load() {
    const map = options.map();
    // offline, the request fails, and its extent would never be asked again
    if (!map || !options.online()) return;
    // hidden, they are loaded only for the page to be told about those of its first view
    const checking = options.check() && !biodivChecked;
    if (!options.visible() && !checking) return;
    const view = options.view();

    if (!swissChecked) {
      swissChecked = true;
      if (intersects(view, swissExtent)) {
        respecterCestProtegerService.hasArea(view).then(
          (hasArea) => hasArea && notify(),
          () => {}
        );
      }
    }

    // the page of a located document is told about the areas it crosses whatever the zoom: a long route is first seen
    // zoomed out, where the areas are hidden. Those around its points are asked, not those of the view
    const points = checking ? documentPoints(options.documents()?.[0]) : [];
    let extent: Extent;
    if (map.getZoom() >= PROTECTION_AREAS_MIN_ZOOM) {
      if (loadedExtents.some((loaded) => contains(loaded, view))) return;
      const margin = (view[2] - view[0]) / 2;
      extent = [view[0] - margin, view[1] - margin, view[2] + margin, view[3] + margin];
    } else if (points.length) {
      extent = pointsExtent(points);
      // asked already: the map loads and moves at once
      if (loadedExtents.some((loaded) => contains(loaded, extent))) return;
    } else {
      // zoomed out, the areas are hidden: nothing to load
      return;
    }
    loadedExtents.push(extent);

    const answer = biodivSportsService
      .fetchData(extentToLonLat(extent), options.activities() ?? undefined, $language.current!)
      .then((response) => {
        const results = (response as { data?: { results?: BiodivResult[] } } | undefined)?.data?.results ?? [];
        for (const result of results) areas.set(result.id, biodivFeature(result));
        (options.map()?.getSource('protection') as GeoJSONSource | undefined)?.setData({
          type: 'FeatureCollection',
          features: [...areas.values()],
        });
        return results;
      })
      .catch((error) => {
        // loaded again on the next move
        options.map()?.once('moveend', () => loadedExtents.splice(loadedExtents.indexOf(extent), 1));
        throw error;
      });

    if (!biodivChecked) {
      const viewLonLat = extentToLonLat(view) as Extent;
      answer.then(
        (results) => {
          biodivChecked = true;
          const flying = !!options.activities()?.includes('paragliding');
          const crossed = areasCrossed(results, options.documents()?.[0], viewLonLat, flying);
          if (crossed.length) {
            notify();
            options.onCrossed(crossed);
          }
        },
        () => {}
      );
    }
  }

  return {
    load,
    // those loaded among these ids
    features: (ids: number[]) => ids.flatMap((id) => areas.get(id) ?? []),
  };
}
