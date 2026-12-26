import { inject, onBeforeUnmount } from 'vue';
import { routerKey } from 'vue-router';

/**
 * A layer over the page (the image viewer, the full screen search of the phone) that the back button (browser, phone)
 * closes instead of leaving the page: the open layer is a history entry of its own, on the same URL.
 *
 * The router must not see this entry: it would take going back from it for a navigation to the same page (route
 * watchers, scroll to the top), so it doesn't listen to the history while the layer holds it.
 *
 * `mark` names the entry in the history state; `close` hides the layer, when back or a link leaves it. The component
 * calls `opened()` when the layer shows, and `closed()` when its own controls (button, Escape...) hide it. Without a
 * router (unit tests of a component alone), the layer just has no history entry.
 */
export function useBackCloses(mark: string, close: () => void) {
  // no warning without one, unlike useRouter()
  const router = inject(routerKey, null);

  // - 'none': no entry
  // - 'open': the entry is the current one, the layer is shown
  // - 'leaving': the layer was closed by its own controls: history.back() is on its way
  let historyEntry: 'none' | 'open' | 'leaving' = 'none';
  // once 'leaving' is over
  let left: Promise<void> = Promise.resolve();
  let onLeft = () => {};

  function release() {
    historyEntry = 'none';
    window.removeEventListener('popstate', onPopstate);
    router!.listening = true;
    onLeft();
  }

  // the router's popstate listener, added first, has already ignored the event
  function onPopstate() {
    const closedByBack = historyEntry === 'open';
    release();
    if (closedByBack) {
      close();
    }
  }

  const removeNavigationGuard = router?.beforeEach(async (to, from) => {
    if (historyEntry === 'leaving') {
      // what was picked in the layer changes the address (a filter): not before the page's entry is back, or going back
      // would undo it
      await left;
      return;
    }
    if (historyEntry === 'open') {
      // a link of the layer or of the page: the new page takes the place of the layer's entry, back then goes to the
      // page the layer was opened on, as without the layer
      release();
      close();
      // the router keeps the state of the entry it replaces
      const state = { ...history.state };
      delete state[mark];
      history.replaceState(state, '');
      return { path: to.path, query: to.query, hash: to.hash, replace: true };
    }
    if (historyEntry === 'none' && history.state?.[mark] && to.fullPath === from.fullPath) {
      // forward to the entry of a closed layer: cancelled, the router then goes back to the page's entry
      return false;
    }
  });

  function opened() {
    if (!router || historyEntry !== 'none') {
      return;
    }
    // the router's state is kept (position, scroll), so that it finds its way when it listens again
    history.pushState({ ...history.state, [mark]: true }, '');
    historyEntry = 'open';
    router!.listening = false;
    window.addEventListener('popstate', onPopstate);
  }

  function closed() {
    if (historyEntry === 'open') {
      // closed by the layer: its history entry goes, the router listens again once back on the page's entry
      historyEntry = 'leaving';
      left = new Promise((resolve) => (onLeft = resolve));
      history.back();
    }
  }

  onBeforeUnmount(() => {
    if (historyEntry === 'leaving') {
      // the layer's component goes with it (a filter replaces its input): the router must still not see going back
      void left.then(() => removeNavigationGuard?.());
      return;
    }
    removeNavigationGuard?.();
    if (historyEntry !== 'none') {
      release();
    }
  });

  return { opened, closed };
}
