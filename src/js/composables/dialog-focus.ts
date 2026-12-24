import { onScopeDispose, toValue, watch, type MaybeRefOrGetter, type Ref } from 'vue';

// The keyboard in a modal dialog, over a page that waits (aria-modal): the focus goes into it when it opens, Tab stays
// in it, and the focus goes back where it was once it is closed.

const FOCUSABLE =
  'a[href], button, input, select, textarea, summary, [contenteditable="true"], [tabindex]:not([tabindex="-1"])';

const isShown = (element: HTMLElement) => element.checkVisibility?.() ?? true;

// the dialogs open, the last one over the others: only this one minds a focus lost
const dialogs: symbol[] = [];

/** `dialog` is the element of the dialog, with tabindex="-1": it takes the focus itself, no keyboard opens on a phone */
export function useDialogFocus(isOpen: MaybeRefOrGetter<boolean>, dialog: Readonly<Ref<HTMLElement | null>>) {
  const token = Symbol('dialog-focus');
  let opener: HTMLElement | null = null;

  const holds = (element: Element | null) => Boolean(element && dialog.value?.contains(element));
  // on nothing: an element that disappears or a click beside leaves it to the page
  const isLost = (element: Element | null) => !element || element === document.body;

  function onKeydown(event: KeyboardEvent) {
    if (event.key !== 'Tab' || event.defaultPrevented || dialogs.at(-1) !== token || !dialog.value) return;
    const active = document.activeElement;
    if (!holds(active) && !isLost(active)) return;
    const focusable = [...dialog.value.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
      (element) => element.tabIndex >= 0 && !element.matches(':disabled') && isShown(element)
    );
    const [first, last] = [focusable[0], focusable.at(-1)];
    const leaving =
      isLost(active) || !first || (event.shiftKey ? active === first || active === dialog.value : active === last);
    if (!leaving) return;
    event.preventDefault();
    ((event.shiftKey ? last : first) ?? dialog.value).focus();
  }

  function close() {
    const index = dialogs.indexOf(token);
    if (index < 0) return;
    dialogs.splice(index, 1);
    document.removeEventListener('keydown', onKeydown);
    // unless something else took it already
    const active = document.activeElement;
    if (opener?.isConnected && (holds(active) || isLost(active))) opener.focus({ preventScroll: true });
    opener = null;
  }

  // sync: what has the focus when it opens, before anything in the dialog takes it
  watch(
    () => toValue(isOpen),
    (open) => {
      close();
      if (!open) return;
      const active = document.activeElement as HTMLElement | null;
      opener = isLost(active) ? null : active;
      dialogs.push(token);
      document.addEventListener('keydown', onKeydown);
    },
    { immediate: true, flush: 'sync' }
  );
  // once it is drawn, unless its page has put the focus on one of its fields
  watch(
    [() => toValue(isOpen), dialog],
    ([open, element]) => {
      if (open && element && !holds(document.activeElement)) element.focus({ preventScroll: true });
    },
    { immediate: true, flush: 'post' }
  );
  onScopeDispose(close);
}
