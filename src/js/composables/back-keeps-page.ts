import { inject, onScopeDispose, toValue, type MaybeRefOrGetter } from 'vue';
import { routerKey } from 'vue-router';

/**
 * A layer over the page whose content changes the address (the filters of a list): the back button (browser, phone)
 * closes it, and the page keeps its address. useBackCloses() is for the layers that leave the address alone: any
 * navigation closes them.
 *
 * On the first page of the visit, back leaves the site: there is nothing to cancel.
 */
export function useBackKeepsPage(isOpen: MaybeRefOrGetter<boolean>, close: () => void) {
  // no warning without one (unit tests of a component alone), unlike useRouter()
  const router = inject(routerKey, null);
  if (!router) return;

  let popped = false;

  // the history of the router calls all its listeners before the first guard runs. A popstate listener of our own would
  // come after the guards in Chrome, even in the capture phase
  const stopListening = router.options.history.listen(() => {
    // the router does not listen while a layer over this one holds an entry of the history (useBackCloses)
    if (!router!.listening || !toValue(isOpen)) return;
    popped = true;
    // the guards run before the next task
    setTimeout(() => (popped = false));
  });

  const removeGuard = router.beforeEach(() => {
    if (!popped) return;
    popped = false;
    close();
    // the router goes back to the entry of the page
    return false;
  });

  onScopeDispose(() => {
    stopListening();
    removeGuard();
  });
}
