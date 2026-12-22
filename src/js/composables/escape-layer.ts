import { onScopeDispose, toValue, watch, type MaybeRefOrGetter } from 'vue';

// Escape closes one thing at a time, the one opened last: a menu over a sheet over a full window map. Each layer
// (menu, dialog, sheet, pinned map...) tells here when it is open; the key is handled once, by the topmost, and the
// layers under it keep their state. It is left alone (preventDefault) for the others: a layer that handles Escape
// itself, an inner one that came first, ignores a key already handled.
const layers: symbol[] = [];

/**
 * Escape calls `close` while `isOpen` is true and this is the topmost open layer of the page. `close` is called with
 * the event, e.g. to give the focus back to what opened the layer.
 */
export function useEscapeLayer(isOpen: MaybeRefOrGetter<boolean>, close: (event: KeyboardEvent) => void) {
  const token = Symbol('escape-layer');

  function onKeydown(event: KeyboardEvent) {
    if (event.key !== 'Escape' || event.defaultPrevented || layers.at(-1) !== token) return;
    event.preventDefault();
    close(event);
  }

  function leave() {
    const index = layers.indexOf(token);
    if (index >= 0) layers.splice(index, 1);
    document.removeEventListener('keydown', onKeydown);
  }

  // sync: the order of the layers is the order they open in
  watch(
    () => toValue(isOpen),
    (open) => {
      leave();
      if (!open) return;
      layers.push(token);
      document.addEventListener('keydown', onKeydown);
    },
    { immediate: true, flush: 'sync' }
  );
  onScopeDispose(leave);
}
