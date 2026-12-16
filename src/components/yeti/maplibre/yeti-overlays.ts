// The overlays of Yeti on the shared map, in the order they are added: from the bottom of the stack
import type { Translate, YetiOverlay } from './overlay';
import { riskOverlay } from './risk-overlay';

export const yetiOverlays = ($gettext: Translate): YetiOverlay[] => [riskOverlay($gettext)];
