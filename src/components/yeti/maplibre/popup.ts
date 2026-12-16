// The popup of an overlay on the map: a Vue component rendered in a MapLibre popup, with the app context of the page (the
// translations and the global components the popup uses)
import { type LngLatLike, type Map as MapLibreMap, Popup } from 'maplibre-gl';
import { type AppContext, type Component, h, render } from 'vue';

import './popup.css';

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

export function createPopup(map: MapLibreMap, appContext: AppContext): OverlayPopup {
  const element = document.createElement('div');
  const popup = new Popup({
    closeButton: false,
    closeOnClick: false,
    closeOnMove: false,
    maxWidth: 'none',
    className: 'yeti-popup',
    anchor: 'top-left',
    offset: 6,
  });
  popup.setDOMContent(element);
  let current: PopupOwner | undefined;
  // the content goes with the popup, however it is closed
  popup.on('close', () => {
    current = undefined;
    render(null, element);
  });
  const owns = (owner?: PopupOwner) => owner === undefined || owner === current;

  return {
    open(lngLat, component, props = {}, owner) {
      // the one open first: MapLibre emits `close` at once when addTo replaces an open popup, which would take away the
      // content rendered for the new one
      popup.remove();
      const vnode = h(component, { ...props, onClose: () => popup.remove() });
      vnode.appContext = appContext;
      render(vnode, element);
      current = owner;
      popup.setLngLat(lngLat).addTo(map);
    },
    close(owner) {
      if (owns(owner)) popup.remove();
    },
    isOpen: (owner) => popup.isOpen() && owns(owner),
  };
}
