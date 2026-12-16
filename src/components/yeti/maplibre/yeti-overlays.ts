// The overlays of Yeti on the shared map, in the order they are added: from the bottom of the stack
import { coverageOverlay } from './coverage-overlay';
import { iconOverlays } from './icon-overlays';
import type { Translate, YetiOverlay } from './overlay';
import { riskOverlay } from './risk-overlay';

// the coverage under the risk: it whitens the map around the area, the risk is drawn over it
export const yetiOverlays = ($gettext: Translate): YetiOverlay[] => [
  coverageOverlay($gettext),
  riskOverlay($gettext),
  ...iconOverlays($gettext),
];
