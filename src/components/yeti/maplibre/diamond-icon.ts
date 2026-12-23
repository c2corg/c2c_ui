// The diamond of IconBra (one source for the popup, the map and the chip of the layer panel), as the SVG of an image.
// A module of its own: the bulletins overlay (and turf with it) is only loaded where the bulletins are offered
import { h, render } from 'vue';

import IconBra from '@/components/generics/icons/IconBra.vue';

export const ICON_SIZE = 80;

export function diamondSvg(level: number): string {
  const container = document.createElement('div');
  render(h(IconBra, { level, size: ICON_SIZE }), container);
  const svg = container.innerHTML;
  render(null, container);
  return svg;
}
