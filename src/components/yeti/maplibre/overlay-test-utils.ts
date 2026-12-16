// For the specs of the overlays: the host the page gives them
import { vi } from 'vitest';

import type { OverlayHost } from './overlay';

import type { MapPointerHandler } from '@/components/map/map-extension';

// handlers added, and a popup that records what it is asked
export function fakeHost() {
  const handlers: MapPointerHandler[] = [];
  const popup = { open: vi.fn(), close: vi.fn(), isOpen: vi.fn(() => false) };
  const host: OverlayHost & { handlers: MapPointerHandler[] } = {
    handlers,
    popup,
    addPointerHandler(handler) {
      handlers.push(handler);
      return () => handlers.splice(handlers.indexOf(handler), 1);
    },
  };
  return host;
}
