// A modal's visibility, shown and hidden by its parent through a template ref (modal.show(), modal.hide()), hidden by
// Escape too
import { ref } from 'vue';

import { useEscapeLayer } from './escape-layer';

// the emit of defineEmits<{ show: []; hide: [] }>(): one signature per event
export function useModal(emit: { (event: 'show'): void; (event: 'hide'): void }) {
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

  return { visible, show, hide };
}
