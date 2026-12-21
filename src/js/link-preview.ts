/**
 * The previews of the links to documents ([[routes/123|...]] in the texts): with a mouse, a link hovered for a moment
 * opens a popup with the summary of its document (LinkPreview.vue, one for the whole site); also when the link gets the
 * keyboard focus. Nothing on touch screens, where a tap follows the link.
 *
 * The popup stays open while the mouse is on the link or on the popup, itself a link to the document.
 */
import { ref, shallowRef } from 'vue';

import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import { isHttpError } from '@/js/apis/http';
import type { Image } from '@/js/image-urls';
import { fetchPreviewFallback } from '@/js/link-preview-fallback';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

// the documents with a preview (v6_api GET /<type>s/:id/:lang/preview)
const PREVIEWED_TYPES = ['route', 'waypoint', 'outing', 'article', 'book'];

// how long the mouse stays on a link before its popup opens: long enough not to open it when the mouse only passes
const OPEN_DELAY = 300;
// shorter when a popup is already open: the user is looking at the previews
const NEXT_OPEN_DELAY = 120;
// how long the popup stays once the mouse left: the time to reach it from the link
const CLOSE_DELAY = 250;
// an answer slower than this: the popup opens without waiting for it, with grey lines
const SLOW_DELAY = 200;
// how long a preview is kept, in case the document changes
const CACHE_AGE = 5 * 60 * 1000;

export type DocumentPreview = C2cDocument & { image?: Image | null };

export type PreviewedLink = {
  anchor: HTMLElement;
  // a link on several lines has a box per line: the one the mouse is on
  line: number;
  documentType: string;
  id: number;
  lang: string;
  // the address of the link, in the router
  path: string;
};

export type LinkTarget = Pick<PreviewedLink, 'documentType' | 'id' | 'lang' | 'path'>;

/** The popup shown: its link, and its document once loaded */
export const linkPreview = shallowRef<{ link: PreviewedLink; document: DocumentPreview | null } | null>(null);

/** True once a link was hovered: App.vue then renders (and loads) LinkPreview */
export const linkPreviewRequested = ref(false);

let openTimer: ReturnType<typeof setTimeout> | undefined;
let closeTimer: ReturnType<typeof setTimeout> | undefined;
let slowTimer: ReturnType<typeof setTimeout> | undefined;
// the last link asked: the answer of another one is not shown
let asked: PreviewedLink | null = null;

const cache = new Map<string, { time: number; preview: Promise<DocumentPreview | null> }>();

// TODO: remove with link-preview-fallback.ts. True once the API gave a document but not its preview: it has no previews
let withoutEndpoint = false;

async function fetchPreview(documentType: string, id: number, lang: string): Promise<DocumentPreview | null> {
  const service = c2c[documentType as 'route'] as DocumentService;
  if (!withoutEndpoint) {
    try {
      return await fetchFromEndpoint(service, id, lang);
    } catch (error) {
      if (!isHttpError(error) || error.response?.status !== 404) {
        throw error;
      }
    }
  }
  // no such endpoint, or no such document: the same error, which this one then gives too
  const preview = await fetchPreviewFallback(service, id, lang);
  withoutEndpoint = true;
  return preview;
}

async function fetchFromEndpoint(service: DocumentService, id: number, lang: string): Promise<DocumentPreview | null> {
  let { data } = await service.getPreview(id, lang);
  if ('redirects_to' in data && data.redirects_to) {
    // a merged document: the one it was merged into
    ({ data } = await service.getPreview(data.redirects_to, lang));
  }
  return 'document_id' in data ? (data as DocumentPreview) : null;
}

function loadPreview({ documentType, id, lang }: LinkTarget): Promise<DocumentPreview | null> {
  const key = `${documentType}/${id}/${lang}`;
  const cached = cache.get(key);
  if (cached && Date.now() - cached.time < CACHE_AGE) {
    return cached.preview;
  }
  const preview = fetchPreview(documentType, id, lang).catch((error: unknown) => {
    // no such document: not asked again. Another error (network...) may not last
    if (!isHttpError(error) || error.response?.status !== 404) {
      cache.delete(key);
    }
    return null;
  });
  cache.set(key, { time: Date.now(), preview });
  return preview;
}

async function open(link: PreviewedLink) {
  close();
  if (!link.anchor.isConnected) {
    return;
  }
  asked = link;
  linkPreviewRequested.value = true;
  slowTimer = setTimeout(() => (linkPreview.value = { link, document: null }), SLOW_DELAY);
  const document = await loadPreview(link);
  if (asked !== link) {
    return;
  }
  clearTimeout(slowTimer);
  // no popup without a document, nor for a link gone meanwhile (its text changed)
  if (document && link.anchor.isConnected) {
    linkPreview.value = { link, document };
  } else {
    close();
  }
}

// not the one about to open: the mouse may already be on another link
function close() {
  clearTimeout(closeTimer);
  clearTimeout(slowTimer);
  asked = null;
  linkPreview.value = null;
}

/** Closes the popup, and forgets the one about to open */
export function closeLinkPreview() {
  clearTimeout(openTimer);
  close();
}

/** Closes the popup of a link of this element, about to change or to go */
export function closeLinkPreviewIn(container: HTMLElement | null) {
  if (asked && container?.contains(asked.anchor)) {
    closeLinkPreview();
  }
}

/** The mouse is on the link of the popup, or on the popup */
export function keepLinkPreview() {
  clearTimeout(closeTimer);
}

/** The mouse left the link of the popup, or the popup */
export function leaveLinkPreview() {
  clearTimeout(openTimer);
  clearTimeout(closeTimer);
  closeTimer = setTimeout(close, CLOSE_DELAY);
}

// a mouse or a trackpad, whatever the size of the window
const canHover = () => window.matchMedia?.('(hover: hover) and (pointer: fine)').matches ?? false;

// the line of a link under the mouse, the first one without a mouse
function lineAt(anchor: HTMLElement, event: MouseEvent): number {
  const lines = Array.from(anchor.getClientRects());
  return Math.max(
    0,
    lines.findIndex((line) => event.clientY >= line.top && event.clientY <= line.bottom)
  );
}

/** Opens the preview of the document of a link when it is hovered or focused */
export function previewOnHover(anchor: HTMLElement, target: LinkTarget) {
  if (!PREVIEWED_TYPES.includes(target.documentType)) {
    return;
  }

  const openSoon = (line: number) => {
    if (asked?.anchor === anchor) {
      // back on the link of the popup
      keepLinkPreview();
      return;
    }
    clearTimeout(openTimer);
    openTimer = setTimeout(
      () => void open({ ...target, anchor, line }),
      linkPreview.value ? NEXT_OPEN_DELAY : OPEN_DELAY
    );
  };

  anchor.addEventListener('pointerenter', (event) => {
    // the finger or the pen of a device that has a mouse too
    if (event.pointerType === 'mouse' && canHover()) {
      openSoon(lineAt(anchor, event));
    }
  });
  anchor.addEventListener('pointerleave', leaveLinkPreview);
  anchor.addEventListener('focus', () => {
    // the keyboard, not a click
    if (canHover() && anchor.matches(':focus-visible')) {
      openSoon(0);
    }
  });
  anchor.addEventListener('blur', leaveLinkPreview);
  // the link is followed
  anchor.addEventListener('click', closeLinkPreview);
}

// the space between the link and the popup, and between the popup and the edges of the window
export const LINK_GAP = 8;
const EDGE_GAP = 8;

type Box = { left: number; top: number; bottom: number };
type Size = { width: number; height: number };

/**
 * Where the popup goes in the window: under the line of the link, or above without room under it (its bottom is then
 * what stays in place when its height changes)
 */
export function placeLinkPreview(line: Box, popup: Size, page: Size) {
  const left = Math.max(EDGE_GAP, Math.min(line.left, page.width - popup.width - EDGE_GAP));
  const roomUnder = page.height - line.bottom;
  const under = popup.height + LINK_GAP + EDGE_GAP <= roomUnder || roomUnder >= line.top;
  return under
    ? { above: false, left, top: line.bottom + LINK_GAP }
    : { above: true, left, bottom: page.height - line.top + LINK_GAP };
}
