// For the specs of the overlays: the host the page gives them
import { vi } from 'vitest';
import { ref, type Component } from 'vue';

import type { OverlayHost, OverlaySheet } from './overlay';

import type { MapPointerHandler } from '@/components/map/map-extension';
import type { OverlayPopup, PopupOwner } from '@/components/map/overlay-popup';

// handlers added, and a popup and a sheet that record what they are asked. The map of the host offers all, has no
// document, and counts the clicks given to the handlers as C2cMap counts those of the map
export function fakeHost() {
  const handlers: MapPointerHandler[] = [];
  // as the real one: one card at a time, closed only by its owner
  let owner: PopupOwner | undefined;
  let shown = false;
  const popup = {
    open: vi.fn<OverlayPopup['open']>((_lngLat, _component, _props, by) => {
      shown = true;
      owner = by;
    }),
    close: vi.fn<OverlayPopup['close']>((by) => {
      if (by !== undefined && by !== owner) return;
      shown = false;
      owner = undefined;
    }),
    isOpen: vi.fn<OverlayPopup['isOpen']>((by) => shown && (by === undefined || by === owner)),
  };
  // the sheet of the map, as the real one: one card at a time, close() takes away that of its component only
  const sheet = {
    card: null as { component: Component; props: Record<string, unknown> } | null,
    open: vi.fn<OverlaySheet['open']>((component, props) => {
      sheet.card = { component, props };
    }),
    close: vi.fn<OverlaySheet['close']>((component) => {
      if (sheet.card?.component === component) sheet.card = null;
    }),
  };
  // what a spec may change
  const state = {
    snowOverlays: ref(true),
    airspacesOverlay: ref(true),
    skiRoutesSelectable: true,
    clicks: 0,
    resets: 0,
  };
  const host = {
    handlers,
    popup,
    sheet,
    state,
    setAttributions: vi.fn<OverlayHost['setAttributions']>(),
    openBulletin: vi.fn<OverlayHost['openBulletin']>(),
    snowOverlays: () => state.snowOverlays.value,
    airspacesOverlay: () => state.airspacesOverlay.value,
    skiRoutesSelectable: () => state.skiRoutesSelectable,
    clickCount: () => state.clicks,
    resetCount: () => state.resets,
    hasDocumentAt: vi.fn<OverlayHost['hasDocumentAt']>(() => false),
    // a click of the map that no handler of these had
    click(shiftKey = false) {
      state.clicks++;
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
