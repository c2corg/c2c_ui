// The overlays of Yeti on the shared map, in the order they are added: from the bottom of the stack
import { bulletinsOverlay } from './bulletins-overlay';
import { coverageOverlay } from './coverage-overlay';
import { meteoOverlay } from './meteo-overlay';
import type { Translate, YetiOverlay } from './overlay';
import { riskOverlay } from './risk-overlay';
import { routeOverlay } from './route-overlay';
import { winterRoutesOverlay } from './winter-routes-overlay';

// the coverage under the risk: it whitens the map around the area, the risk is drawn over it. In 3D, MapLibre blends the
// risk (multiply) with nothing if a layer of symbols or circles is right under it (maplibre/maplibre-gl-js#9103)
export const yetiOverlays = ($gettext: Translate): YetiOverlay[] => [
  coverageOverlay($gettext),
  riskOverlay($gettext),
  bulletinsOverlay($gettext),
  // the routes over the bulletins, as before
  winterRoutesOverlay($gettext),
  routeOverlay($gettext),
  meteoOverlay(),
];
