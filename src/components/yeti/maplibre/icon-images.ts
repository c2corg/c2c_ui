// An SVG as an image of the map (map.addImage): symbols use them as icons
import type { Map as MapLibreMap } from 'maplibre-gl';

export const svgDataUrl = (svg: string) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);

export async function loadImage(src: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}

// adds the image once; the icon of a layer comes when it is ready: the layer waits for it
export async function addSvgImage(map: MapLibreMap, id: string, svg: string, size: number) {
  if (map.hasImage(id)) return;
  const image = await loadImage(svgDataUrl(svg));
  // the map may be gone, or another call may have been first
  if (!map.hasImage(id)) map.addImage(id, image, { pixelRatio: Math.max(1, image.width / size) });
}
