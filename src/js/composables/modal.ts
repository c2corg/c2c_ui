// A modal's visibility, shown and hidden by its parent through a template ref (modal.show(), modal.hide()), hidden by
// Escape too; it keeps the keyboard while it is open (dialog-focus.ts)
import { ref, type Ref } from 'vue';

import { useDialogFocus } from './dialog-focus';
import { useEscapeLayer } from './escape-layer';

// the emit of defineEmits<{ show: []; hide: [] }>(): one signature per event; `dialog`: its element, with tabindex="-1"
export function useModal(
  emit: { (event: 'show'): void; (event: 'hide'): void },
  dialog: Readonly<Ref<HTMLElement | null>>
) {
  const visible = ref(false);

  function show() {
    visible.value = true;
    emit('show');
  }

  function hide() {
    visible.value = false;
    emit('hide');
  }

  useEscapeLayer(visible, hide);
  useDialogFocus(visible, dialog);

  return { visible, show, hide };
}
