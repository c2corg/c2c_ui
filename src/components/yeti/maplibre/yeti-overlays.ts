// The overlays of Yeti on the shared map, in the order they are added: from the bottom of the stack
import { bulletinsOverlay } from './bulletins-overlay';
import { coverageOverlay } from './coverage-overlay';
import { meteoOverlay } from './meteo-overlay';
import type { Translate, YetiOverlay } from './overlay';
import { riskOverlay } from './risk-overlay';
import { routeOverlay } from './route-overlay';
import { winterRoutesOverlay } from './winter-routes-overlay';

// the coverage under the bulletins, which are under the risk: the coverage whitens the map around the area, the bulletins
// are the danger of the regions, the risk (its image, its extent) is the one computed for a route, drawn over all of them
export const yetiOverlays = ($gettext: Translate): YetiOverlay[] => [
  coverageOverlay($gettext),
  bulletinsOverlay($gettext),
  riskOverlay($gettext),
  // the routes over the risk, as before
  winterRoutesOverlay($gettext),
  routeOverlay($gettext),
  meteoOverlay(),
];
