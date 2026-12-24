// The popup of an overlay on the map: a Vue component rendered in a MapLibre popup, with the app context of the page (the
// translations and the global components the popup uses)
import { type LngLatLike, type Map as MapLibreMap, Popup } from 'maplibre-gl';
import { type AppContext, type Component, h, render } from 'vue';

import './overlay-popup.css';

// the popup is shared by the overlays: the one that opens it is its owner (any value of its own, a symbol), and only
// its owner closes it from then on: an overlay hidden must not take away the card of another
export type PopupOwner = symbol;

export interface OverlayPopup {
  // shows the component at the place, instead of the one open: `close` is called by its own close button
  open(lngLat: LngLatLike, component: Component, props?: Record<string, unknown>, owner?: PopupOwner): void;
  // closes it: with an owner, only if it is the owner of the card open
  close(owner?: PopupOwner): void;
  // open: with an owner, and the card is its
  isOpen(owner?: PopupOwner): boolean;
}

// the space kept between a card and the edges of the map when it moves the map to show it whole: more on the right and at
// the bottom, where the scale and the attribution are
type Padding = { top: number; right: number; bottom: number; left: number };
const VIEW_PADDING: Padding = { top: 10, right: 40, bottom: 40, left: 10 };

// What to move the map by, in pixels, for a box to be whole in its container with a padding: to the right and down for a
// box cut on the left or the top, as MapLibre's `panBy`. A box bigger than the container shows its top left corner
export function panToShow(box: DOMRect, container: DOMRect, padding = VIEW_PADDING): [number, number] {
  const move = (start: number, end: number, from: number, to: number, before: number, after: number) => {
    let by = 0;
    if (end > to - after) by = end - (to - after);
    if (start - by < from + before) by = start - (from + before);
    return by;
  };
  return [
    move(box.left, box.right, container.left, container.right, padding.left, padding.right),
    move(box.top, box.bottom, container.top, container.bottom, padding.top, padding.bottom),
  ];
}

// `onToggle` is told when a card opens (true) and when it goes (false), a card that replaces another included
export function createPopup(
  map: MapLibreMap,
  appContext: AppContext,
  onToggle?: (open: boolean) => void
): OverlayPopup {
  const element = document.createElement('div');
  const popup = new Popup({
    closeButton: false,
    closeOnClick: false,
    closeOnMove: false,
    maxWidth: '',
    className: 'map-overlay-popup',
    anchor: 'top-left',
    offset: 6,
  });
  popup.setDOMContent(element);
  let current: PopupOwner | undefined;

  // the card is whole in the map: the map moves for it when it opens, and again when its content changes its size (an
  // image or a text that comes late)
  const showWhole = () => {
    const box = element.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const [x, y] = panToShow(box, map.getContainer().getBoundingClientRect());
    if (x || y) map.panBy([x, y], { duration: 250 });
  };
  // made when the first card opens
  let resizes: ResizeObserver | undefined;

  // the content goes with the popup, however it is closed
  popup.on('close', () => {
    current = undefined;
    resizes?.disconnect();
    render(null, element);
    onToggle?.(false);
  });
  const owns = (owner?: PopupOwner) => owner === undefined || owner === current;
  const close = (owner?: PopupOwner) => {
    if (owns(owner)) popup.remove();
  };

  return {
    open(lngLat, component, props = {}, owner) {
      // the one open first: MapLibre emits `close` at once when addTo replaces an open popup, which would take away the
      // content rendered for the new one
      popup.remove();
      const vnode = h(component, { ...props, onClose: () => close(owner) });
      vnode.appContext = appContext;
      render(vnode, element);
      current = owner;
      popup.setLngLat(lngLat).addTo(map);
      onToggle?.(true);
      // observed once opened: it tells the size at once, the first time the map moves
      if (typeof ResizeObserver !== 'undefined') (resizes ??= new ResizeObserver(showWhole)).observe(element);
    },
    close,
    isOpen: (owner) => popup.isOpen() && owns(owner),
  };
}
