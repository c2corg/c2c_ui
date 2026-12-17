// For the specs of the overlays: the host the page gives them
import { vi } from 'vitest';

import type { OverlayHost } from './overlay';

import type { MapPointerHandler } from '@/components/map/map-extension';
import type { OverlayPopup, PopupOwner } from '@/components/map/overlay-popup';

// handlers added, and a popup that records what it is asked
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
  const host = {
    handlers,
    popup,
    setAttributions: vi.fn<OverlayHost['setAttributions']>(),
    addPointerHandler(handler: MapPointerHandler) {
      handlers.push(handler);
      return () => handlers.splice(handlers.indexOf(handler), 1);
    },
  };
  return host satisfies OverlayHost;
}
