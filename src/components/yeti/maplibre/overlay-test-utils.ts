// For the specs of the overlays: the host the page gives them
import { vi } from 'vitest';
import { ref, type Component } from 'vue';

import type { OverlayHost } from './overlay';

import type { MapPointerHandler, OverlaySheet } from '@/components/map/map-extension';

// handlers added, and a sheet that records what it is asked. The map of the host offers all, has no
// document, and counts the clicks without Shift given to the handlers as C2cMap does those of the map
export function fakeHost() {
  const handlers: MapPointerHandler[] = [];
  // the sheet of the map, as the real one: one card at a time, closed only by its owner (its component when it has none)
  const sheet = {
    card: null as { component: Component; props: Record<string, unknown>; owner: Component | symbol } | null,
    open: vi.fn<OverlaySheet['open']>((component, props, _event, { owner = component } = {}) => {
      sheet.card = { component, props, owner };
    }),
    close: vi.fn<OverlaySheet['close']>((owner) => {
      if (sheet.card?.owner === owner) sheet.card = null;
    }),
    isOpen: vi.fn<OverlaySheet['isOpen']>((owner): boolean => sheet.card?.owner === owner),
  };
  // what a spec may change
  const state = {
    snowOverlays: ref(true),
    airspacesOverlay: ref(true),
    transportOverlay: ref(true),
    skiRoutesSelectable: true,
    resets: 0,
  };
  const host = {
    handlers,
    sheet,
    state,
    setAttributions: vi.fn<OverlayHost['setAttributions']>(),
    openBulletin: vi.fn<OverlayHost['openBulletin']>(),
    snowOverlays: () => state.snowOverlays.value,
    airspacesOverlay: () => state.airspacesOverlay.value,
    transportOverlay: () => state.transportOverlay.value,
    skiRoutesSelectable: () => state.skiRoutesSelectable,
    resetCount: () => state.resets,
    hasDocumentAt: vi.fn<OverlayHost['hasDocumentAt']>(() => false),
    // a click of the map that no handler of these had
    click(shiftKey = false) {
      if (!shiftKey) state.resets++;
    },
    addPointerHandler(handler: MapPointerHandler) {
      const counted: MapPointerHandler = {
        ...handler,
        onClick:
          handler.onClick &&
          ((event, hits) => {
            host.click((event.originalEvent as MouseEvent | undefined)?.shiftKey);
            return handler.onClick!(event, hits);
          }),
      };
      handlers.push(counted);
      return () => handlers.splice(handlers.indexOf(counted), 1);
    },
  };
  return host satisfies OverlayHost;
}
