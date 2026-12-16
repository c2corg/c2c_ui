// The popup of an overlay on the map: a Vue component rendered in a MapLibre popup, with the app context of the page (the
// translations and the global components the popup uses)
import { type LngLatLike, type Map as MapLibreMap, Popup } from 'maplibre-gl';
import { type AppContext, type Component, h, render } from 'vue';

export interface OverlayPopup {
  // shows the component at the place, instead of the one open: `close` is called by its own close button
  open(lngLat: LngLatLike, component: Component, props?: Record<string, unknown>): void;
  close(): void;
  isOpen(): boolean;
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
  // the content goes with the popup, however it is closed
  popup.on('close', () => render(null, element));

  return {
    open(lngLat, component, props = {}) {
      const vnode = h(component, { ...props, onClose: () => popup.remove() });
      vnode.appContext = appContext;
      render(vnode, element);
      popup.setLngLat(lngLat).addTo(map);
    },
    close: () => void popup.remove(),
    isOpen: () => popup.isOpen(),
  };
}
