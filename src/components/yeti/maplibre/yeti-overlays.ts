// The overlays of Yeti on the shared map, in the order they are added: from the bottom of the stack
import { bulletinsOverlay } from './bulletins-overlay';
import { coverageOverlay } from './coverage-overlay';
import { meteoOverlay } from './meteo-overlay';
import type { Translate, YetiOverlay } from './overlay';
import { riskOverlay } from './risk-overlay';
import { routeOverlay } from './route-overlay';
import { winterRoutesOverlay } from './winter-routes-overlay';

// the coverage under the risk: it whitens the map around the area, the risk is drawn over it. The bulletins come after the
// risk: MapLibre blends (multiply) a layer with the previous layer only, so the risk image must follow the coverage
// directly, and it was lost when the bulletins were put between them
export const yetiOverlays = ($gettext: Translate): YetiOverlay[] => [
  coverageOverlay($gettext),
  riskOverlay($gettext),
  bulletinsOverlay($gettext),
  // the routes over the bulletins, as before
  winterRoutesOverlay($gettext),
  routeOverlay($gettext),
  meteoOverlay(),
];
