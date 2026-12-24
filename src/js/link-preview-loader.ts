/**
 * Loads the previews of the links (link-preview.ts, then the popup, LinkPreview.vue) where they can open only: with a
 * mouse or a trackpad, on a page with a link to preview. A phone downloads this file, nothing else.
 */
import { ref } from 'vue';

import type { LinkTarget } from '@/js/link-preview';

// the documents with a preview (v6_api GET /<type>s/:id/:lang/preview)
export const PREVIEWED_TYPES = ['route', 'waypoint', 'outing', 'article', 'book', 'image'];

/** True once a preview opens: App.vue then renders (and loads) LinkPreview */
export const linkPreviewRequested = ref(false);

/** A mouse or a trackpad, whatever the size of the window */
export const canHover = () => window.matchMedia?.('(hover: hover) and (pointer: fine)').matches ?? false;

// Escape pressed while the previews load: the link that has the keyboard focus opens none then
let escaped = false;
const onKey = (event: KeyboardEvent) => {
  escaped ||= event.key === 'Escape';
};

let previews: Promise<typeof import('@/js/link-preview') | undefined> | undefined;

async function loadPreviews() {
  escaped = false;
  window.addEventListener('keydown', onKey);
  try {
    return await import('@/js/link-preview');
  } catch {
    // no network...: the links work without it, and the next text tries again
    previews = undefined;
  } finally {
    window.removeEventListener('keydown', onKey);
  }
}

/** Opens the preview of the document of a link when it is hovered or focused */
export function addLinkPreview(anchor: HTMLElement, target: LinkTarget) {
  if (!PREVIEWED_TYPES.includes(target.documentType) || !canHover()) {
    return;
  }
  previews ??= loadPreviews();
  void previews.then((loaded) => loaded?.previewOnHover(anchor, target, !escaped));
}

/** Closes the popup of a link that is no longer in the page: its text changed, or went */
export function closeGoneLinkPreview() {
  void previews?.then((loaded) => loaded?.closeGoneLinkPreview());
}
