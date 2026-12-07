// Files dragged from the computer and dropped on an element (the GPS files of the map of /map, of the map of the
// edition forms): its listeners, and whether files are dragged over it, for a drop zone to show.
import { ref } from 'vue';

export function useFileDrop(onFiles: (files: File[]) => void, enabled: () => boolean = () => true) {
  // dragenter and dragleave come for each child the pointer goes over: dragging until as many have left
  const dragging = ref(false);
  let depth = 0;

  const hasFiles = (event: DragEvent) => enabled() && !!event.dataTransfer?.types.includes('Files');

  const listeners = {
    dragenter(event: DragEvent) {
      if (!hasFiles(event)) return;
      event.preventDefault();
      depth++;
      dragging.value = true;
    },
    dragover(event: DragEvent) {
      if (!hasFiles(event)) return;
      // the drop is allowed, as a copy
      event.preventDefault();
      event.dataTransfer!.dropEffect = 'copy';
    },
    dragleave(event: DragEvent) {
      if (!hasFiles(event)) return;
      depth = Math.max(0, depth - 1);
      if (!depth) dragging.value = false;
    },
    drop(event: DragEvent) {
      if (!hasFiles(event)) return;
      event.preventDefault();
      depth = 0;
      dragging.value = false;
      const files = Array.from(event.dataTransfer!.files);
      if (files.length) onFiles(files);
    },
  };

  return { dragging, listeners };
}
