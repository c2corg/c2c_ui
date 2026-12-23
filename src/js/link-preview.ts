/**
 * The previews of the links to documents ([[routes/123|...]] in the texts): with a mouse, a link hovered for a moment
 * opens a popup with the summary of its document (LinkPreview.vue, one for the whole site); also when the link gets the
 * keyboard focus. Nothing on touch screens, where a tap follows the link.
 *
 * Loaded by link-preview-loader.ts, for the devices with a mouse only.
 *
 * The popup stays open while the mouse is on the link or on the popup, itself a link to the document.
 */
import { shallowRef } from 'vue';

import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import { isHttpError } from '@/js/apis/http';
import { getImageUrl, type Image } from '@/js/image-urls';
import { canHover, linkPreviewRequested } from '@/js/link-preview-loader';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

// how long the mouse stays on a link before its popup opens: long enough not to open it when the mouse only passes
const OPEN_DELAY = 300;
// its document, then its photo, are asked sooner, for the popup to open with them
const LOAD_DELAY = 80;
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

let openTimer: ReturnType<typeof setTimeout> | undefined;
let loadTimer: ReturnType<typeof setTimeout> | undefined;
// what the popup about to open asked already
let early: { anchor: HTMLElement; preview: Promise<DocumentPreview | null> } | null = null;
let closeTimer: ReturnType<typeof setTimeout> | undefined;
let slowTimer: ReturnType<typeof setTimeout> | undefined;
// the last link asked: the answer of another one is not shown
let asked: PreviewedLink | null = null;
// the link the mouse is on, or whose popup it is on
let mouseOn: HTMLElement | null = null;
// the last link asked for, by the mouse or the keyboard: its popup is open or about to
let wanted: HTMLElement | null = null;

const cache = new Map<string, { time: number; preview: Promise<DocumentPreview | null> }>();

async function fetchPreview(documentType: string, id: number, lang: string): Promise<DocumentPreview | null> {
  const service = c2c[documentType as 'route'] as DocumentService;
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

/** Loads what the popup of a link shows, before it opens */
async function loadEarly(anchor: HTMLElement, target: LinkTarget) {
  const asked = { anchor, preview: loadPreview(target) };
  early = asked;
  // the code of the popup
  linkPreviewRequested.value = true;
  const image = (await asked.preview)?.image;
  // not for a link the mouse only passed over
  if (image && early === asked) {
    loadPhoto(image);
  }
}

// as Thumbnail.vue shows it: the browser takes the format it knows, and finds it in its cache then
function loadPhoto(image: Image) {
  const picture = document.createElement('picture');
  const avif = getImageUrl(image, 'MI', 'avif');
  if (avif) {
    const source = document.createElement('source');
    source.type = 'image/avif';
    source.srcset = avif;
    picture.append(source);
  }
  const img = document.createElement('img');
  picture.append(img);
  img.src = getImageUrl(image, 'MI')!;
}

const savesData = () => !!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData;

function cancelOpening() {
  clearTimeout(openTimer);
  clearTimeout(loadTimer);
  early = null;
}

async function open(link: PreviewedLink) {
  close();
  if (!link.anchor.isConnected) {
    return;
  }
  asked = link;
  linkPreviewRequested.value = true;
  slowTimer = setTimeout(() => (linkPreview.value = { link, document: null }), SLOW_DELAY);
  const document = await (early?.anchor === link.anchor ? early.preview : loadPreview(link));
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
  mouseOn = null;
  cancelOpening();
  close();
}

/** Closes the popup of a link that is no longer in the page */
export function closeGoneLinkPreview() {
  if (asked && !asked.anchor.isConnected) {
    closeLinkPreview();
  }
}

/** The mouse is on the link of the popup, or on the popup */
export function keepLinkPreview() {
  mouseOn = linkPreview.value?.link.anchor ?? null;
  clearTimeout(closeTimer);
}

/** The mouse left the link of the popup, or the popup */
export function leaveLinkPreview() {
  mouseOn = null;
  closeSoon();
}

function closeSoon() {
  cancelOpening();
  clearTimeout(closeTimer);
  closeTimer = setTimeout(close, CLOSE_DELAY);
}

// the line of a link under the mouse, the first one without a mouse
function lineAt(anchor: HTMLElement, event: MouseEvent): number {
  const lines = Array.from(anchor.getClientRects());
  return Math.max(
    0,
    lines.findIndex((line) => event.clientY >= line.top && event.clientY <= line.bottom)
  );
}

/**
 * Opens the preview of the document of a link when it is hovered or focused. `openFocused`: also for the keyboard focus
 * it has already, reached while this module loaded
 */
export function previewOnHover(anchor: HTMLElement, target: LinkTarget, openFocused = true) {
  const openSoon = (line: number) => {
    wanted = anchor;
    if (asked?.anchor === anchor) {
      // back on the link of the popup
      clearTimeout(closeTimer);
      return;
    }
    cancelOpening();
    if (!savesData()) {
      loadTimer = setTimeout(() => void loadEarly(anchor, target), LOAD_DELAY);
    }
    openTimer = setTimeout(
      () => void open({ ...target, anchor, line }),
      linkPreview.value ? NEXT_OPEN_DELAY : OPEN_DELAY
    );
  };

  anchor.addEventListener('pointerenter', (event) => {
    // the finger or the pen of a device that has a mouse too
    if (event.pointerType === 'mouse' && canHover()) {
      mouseOn = anchor;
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
  anchor.addEventListener('blur', () => {
    // not the popup of another link, nor under the mouse
    if (wanted === anchor && mouseOn !== anchor) {
      closeSoon();
    }
  });
  // the link is followed
  anchor.addEventListener('click', closeLinkPreview);

  if (openFocused && canHover() && anchor.matches(':focus-visible')) {
    openSoon(0);
  }
}

// here and not in the popup, for the first one: it can be closed while it loads
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    closeLinkPreview();
  }
});

// the space between the link and the popup, and between the popup and the edges of the window
export const LINK_GAP = 8;
const EDGE_GAP = 8;

type Box = { left: number; top: number; bottom: number };
type Size = { width: number; height: number };

/**
 * Where the popup goes in the window: under the line of the link, or above without room under it (its bottom is then
 * what stays in place when its height changes). `keepAbove`: it is above already
 */
export function placeLinkPreview(line: Box, popup: Size, page: Size, keepAbove = false) {
  const left = Math.max(EDGE_GAP, Math.min(line.left, page.width - popup.width - EDGE_GAP));
  const roomUnder = page.height - line.bottom;
  const under = !keepAbove && (popup.height + LINK_GAP + EDGE_GAP <= roomUnder || roomUnder >= line.top);
  return under
    ? { above: false, left, top: line.bottom + LINK_GAP }
    : { above: true, left, bottom: page.height - line.top + LINK_GAP };
}
