<template>
  <div v-bind="$attrs" class="content markdown-content" ref="container" />
  <!-- the modules of the text (layout-blocks.ts), in their place: outside of the element whose content is replaced -->
  <teleport v-for="slot of moduleSlots" :key="slot.key" :to="slot.element">
    <component :is="slot.component" v-bind="slot.props" />
  </teleport>
  <!-- the previews of the documents of the cards (layout-blocks.ts): each teleports into its card -->
  <document-preview-card v-for="slot of previewSlots" :key="slot.key" v-bind="slot.props" />
  <!-- TODO find a way without aditionnal element
    <div style="clear:both"/> -->
</template>

<script setup lang="ts">
import {
  type Component,
  nextTick,
  onBeforeUnmount,
  onMounted,
  onUnmounted,
  shallowRef,
  useTemplateRef,
  watch,
} from 'vue';
import { useRouter } from 'vue-router';

import DocumentPreviewCard from '@/components/link-preview/DocumentPreviewCard.vue';
import c2c from '@/js/apis/c2c';
import { markArchiveLinks } from '@/js/archive-links';
import { useGlobalProperties } from '@/js/composables/global-properties';
import config from '@/js/config';
import { iconSvg } from '@/js/icons';
import {
  fallBackToBasicImage,
  getEmbeddedImage,
  getEmbeddedImageUrl,
  getThumbnailSize,
  type ImageSize,
} from '@/js/image-urls';
import { type CardKind, layoutCards, layoutTabs, readModules } from '@/js/layout-blocks';
import { injectLinkMarks, linkMarkRoute, markLinks } from '@/js/link-marks';
import type { LinkTarget } from '@/js/link-preview';
import { addLinkPreview, closeGoneLinkPreview, PREVIEWED_TYPES } from '@/js/link-preview-loader';
import { moduleOf } from '@/js/markdown-modules';
import { loadSanitizer } from '@/js/sanitizer';
import {
  addPlayButtons,
  addThumbnails,
  applyCredits,
  playButtonOf,
  readVideoLink,
  videoKey,
  videoKeys,
} from '@/js/video-links';
import type { ViewerImage } from '@/js/vue-plugins/image-viewer';

// copied from vue router : https://github.com/vuejs/vue-router/blob/dev/src/components/link.js
function guardEvent(e: MouseEvent) {
  // don't redirect with control keys
  if (e.metaKey || e.altKey || e.ctrlKey || e.shiftKey) return;
  // don't redirect when preventDefault called
  if (e.defaultPrevented) return;
  // don't redirect on right click
  if (e.button !== undefined && e.button !== 0) return;
  // don't redirect if `target="_blank"`
  const currentTarget = e.currentTarget as Element | null;
  if (currentTarget && currentTarget.getAttribute) {
    const target = currentTarget.getAttribute('target');
    if (/\b_blank\b/i.test(target ?? '')) return;
  }
  // this may be a Weex event which doesn't have this method
  if (e.preventDefault) {
    e.preventDefault();
  }
  return true;
}

const getFontAwesomeSrc = function (prefix: string, iconeName: string) {
  let svgSource = iconSvg({ prefix, iconName: iconeName });
  svgSource = svgSource.replace('fill="currentColor"', 'fill="#F93"');
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgSource);
};

const getEmojiSrc = function (emojiSource: string, svgName: string) {
  if (emojiSource === 'emojione') {
    // the API gives the code points of the emoji: written otherwise, the path could leave the emoji folder
    return /^[0-9a-f-]+$/.test(svgName) ? `https://cdn.jsdelivr.net/emojione/assets/svg/${svgName}.svg` : undefined;
  }

  if (emojiSource === 'c2c-activities') {
    return getFontAwesomeSrc('activity', svgName);
  }

  if (emojiSource === 'c2c-waypoints') {
    return getFontAwesomeSrc('waypoint', svgName);
  }
};

// an image of the content, with the image document it opens in the image viewer
type EmbeddedImage = HTMLImageElement & { c2cExtrapoledDocument: ViewerImage & { type: string } };

const props = defineProps({
  content: {
    type: String,
    required: true,
  },
  // the text of a personal document (outing, profile...): its [video] alone on a line show their thumbnail
  personal: {
    type: Boolean,
    default: false,
  },
  // the document of the text, for its modules (the ideas of outings of the page of a town...)
  documentId: {
    type: Number,
    default: undefined,
  },
});

defineOptions({ inheritAttrs: false });

type MountedModule = { key: number; element: HTMLElement; component: Component; props: Record<string, unknown> };
const moduleSlots = shallowRef<MountedModule[]>([]);
const previewSlots = shallowRef<{ key: number; props: InstanceType<typeof DocumentPreviewCard>['$props'] }[]>([]);

const router = useRouter();
const { $imageViewer, $language, $gettext, $dateUtils } = useGlobalProperties();

// for a moderator on a document page: the links that need a look (link-marks.ts)
const linkMarks = injectLinkMarks();

function applyLinkMarks() {
  const container = containerEl.value;
  if (!linkMarks || !container) {
    return;
  }
  markLinks(
    container,
    linkMarks.value,
    $gettext,
    (link, event) => {
      if (guardEvent(event)) {
        router.push(linkMarkRoute(link));
      }
    },
    (link) => router.resolve(linkMarkRoute(link)).href
  );
}

const containerEl = useTemplateRef<HTMLDivElement>('container');

// lazy images that are not loaded yet would be missing in the printout
function loadAllImages() {
  for (const image of containerEl.value!.querySelectorAll<HTMLImageElement>('img[loading=lazy]')) {
    image.loading = 'eager';
  }
}

/** The icons of the thumbnails of the cards (layout-blocks.ts), by the kind of the card */
function cardIcons(): Partial<Record<CardKind, string>> {
  return {
    video: iconSvg('play'),
    forum: iconSvg('comments'),
    article: iconSvg('newspaper'),
    document: iconSvg('file-lines'),
    outing: iconSvg('flag-checkered'),
    route: iconSvg('route'),
    link: iconSvg('link'),
  };
}

// the last content asked: a content changed while DOMPurify loads is not shown
let computing = 0;
// stops following the width of the rows of cards of the last content (layoutCards)
let stopCardRows = () => {};

async function compute() {
  const asked = ++computing;
  const { sanitizeRichHtml } = await loadSanitizer();
  const container = containerEl.value;
  if (asked !== computing || !container) {
    return;
  }

  const addClasses = function (cssSelector: string, classes: string[]) {
    const nodes = container.querySelectorAll(cssSelector);

    for (const node of nodes) {
      node.classList.add(...classes);
    }
  };

  // the modules leave the elements that are replaced
  if (previewSlots.value.length) {
    previewSlots.value = [];
  }
  if (moduleSlots.value.length) {
    moduleSlots.value = [];
    await nextTick();
    if (asked !== computing) {
      return;
    }
  }

  // props.content comes from wiki articles converted from user-authored markdown:
  // sanitize it before injecting it in the DOM to prevent stored XSS.
  container.innerHTML = sanitizeRichHtml(props.content);
  closeGoneLinkPreview();

  if (props.content.includes('c2c:role')) {
    computeFigures(container.querySelectorAll('figure[c2c\\:role=embedded-figure]'));
    computeImages(container.querySelectorAll<EmbeddedImage>('img[c2c\\:role=embedded-image]'));
    computeEmojis(container.querySelectorAll<HTMLImageElement>('img[c2c\\:role=emoji]'));
    const targets = computeAnchors(container.querySelectorAll<HTMLAnchorElement>('a[c2c\\:role=internal-link]'));

    addClasses('div[c2c\\:role=info]', ['notification', 'is-info']);
    addClasses('div[c2c\\:role=warning]', ['notification', 'is-warning']);
    addClasses('div[c2c\\:role=danger]', ['notification', 'is-danger']);
    addClasses('table[c2c\\:role=ltag]', ['table']);

    // the layout blocks (layout-blocks.ts): before the play buttons, which go with the links of the cards
    stopCardRows();
    stopCardRows = layoutCards(container, {
      thumbnailUrl: (link) => {
        const ref = readVideoLink(link);
        return ref ? c2c.videoThumbnailUrl(videoKey(ref)) : null;
      },
      icons: cardIcons(),
      play: (link) => playButtonOf(link)?.click(),
      preview: (link) => PREVIEWED_TYPES.includes(targets.get(link)?.documentType ?? ''),
      scroll: {
        previous: $gettext('Previous'),
        next: $gettext('Next'),
        previousIcon: iconSvg('chevron-left'),
        nextIcon: iconSvg('chevron-right'),
      },
    });
    previewSlots.value = Array.from(container.querySelectorAll<HTMLElement>('.markdown-card.has-preview')).flatMap(
      (card, key) => {
        const link = card.querySelector<HTMLAnchorElement>('.markdown-card-title a');
        const target = link && targets.get(link);
        const photo = card.querySelector<HTMLElement>('.markdown-card-photo');
        const body = card.querySelector<HTMLElement>('.markdown-card-body');
        if (!target || !photo || !body) {
          return [];
        }
        const { documentType, id, lang } = target;
        const hasDescription = !!card.querySelector('.markdown-card-description');
        return [{ key, props: { photo, body, target: { documentType, id, lang }, hasDescription } }];
      }
    );
    // the popup of the links, but on the cards that show the preview of their document already
    for (const [anchor, target] of targets) {
      if (!anchor.closest('.markdown-card.has-preview .markdown-card-title')) {
        addLinkPreview(anchor, target);
      }
    }
    layoutTabs(container, { tabs: $gettext('Tabs') });
    moduleSlots.value = readModules(container).flatMap((slot, key) => {
      const module = moduleOf(slot.name);
      return module
        ? [
            {
              key,
              element: slot.element,
              component: module.component,
              props: module.props(slot.options, props.documentId),
            },
          ]
        : [];
    });
  }

  // the links of videos: from the sanitized content, which turns the old players into links (sanitize-html.ts)
  addPlayButtons(
    container,
    {
      play: $gettext('play', 'video'),
      close: $gettext('close', 'video'),
      player: (title) => $gettext('Video player: %{title}', { title }),
      watchOn: (site) => $gettext('Watch on %{site} (new tab)', { site }),
    },
    // the shape of the player of a Vimeo or Dailymotion video, from its thumbnail (through the API)
    { thumbnailUrl: (key) => c2c.videoThumbnailUrl(key) }
  );
  if (props.personal) {
    addThumbnails(container, {
      url: (key) => c2c.videoThumbnailUrl(key),
      label: (title) => $gettext('Play the video: %{title}', { title }),
    });
  }
  loadVideoCredits(container, asked);

  // the copies of pages gone (Wayback Machine): readers know they will see an old page
  markArchiveLinks(container, {
    label: (copy) => $gettext('archive %{year}', { year: copy.year }),
    title: (copy) =>
      copy.date
        ? $gettext('Archived copy of %{date} (Wayback Machine) of %{url}', {
            date: $dateUtils.toLocalizedString(copy.date, 'll'),
            url: copy.original,
          })
        : $gettext('Archived copy of %{date} (Wayback Machine) of %{url}', { date: copy.year, url: copy.original }),
  });

  applyLinkMarks();
}

// the videos of GET /videos asked at once
const VIDEOS_PER_REQUEST = 100;

/** Shows the title, author and duration of the videos, once the API gives them (video-links.ts applyCredits) */
function loadVideoCredits(container: HTMLElement, asked: number) {
  const keys = videoKeys(container);
  for (let start = 0; start < keys.length; start += VIDEOS_PER_REQUEST) {
    c2c.getVideos(keys.slice(start, start + VIDEOS_PER_REQUEST)).then((response) => {
      // a content changed meanwhile has its own links
      if (asked === computing) {
        applyCredits(container, response.data.videos, {
          gone: $gettext('video removed'),
          restricted: $gettext('video not playable here'),
        });
      }
    });
  }
}

function computeEmojis(emojis: Iterable<HTMLImageElement>) {
  for (const emoji of emojis) {
    const emojiSource = emoji.attributes.getNamedItem('c2c:emoji-db')!.value;
    const svgName = emoji.attributes.getNamedItem('c2c:svg-name')!.value;
    const src = getEmojiSrc(emojiSource, svgName); // `${svgCdns[emojiSource]}${svgName}.svg`
    if (src) {
      emoji.src = src;
    } else {
      // no source of the HTML received either
      emoji.removeAttribute('src');
    }
  }
}

function computeFigures(figures: Iterable<Element>) {
  for (const figure of figures) {
    const image = figure.children[0];
    const size = image.attributes.getNamedItem('c2c:size');

    if (size) {
      figure.setAttribute('c2c:size', size.value);
    }
  }
}

/**
 * Gives an embedded image the size it will have, from the size of its original (c2c:width and c2c:height, given by the
 * API since v6_api #2579): the page keeps its space while it loads, instead of shifting (#4883). False when unknown.
 */
function reserveImageSpace(image: HTMLImageElement): boolean {
  const original = { width: Number(image.getAttribute('c2c:width')), height: Number(image.getAttribute('c2c:height')) };
  // positive integers only: raw HTML in the text may carry these attributes too, with any value
  const isSize = (size: { width: number; height: number } | undefined): size is { width: number; height: number } =>
    !!size && [size.width, size.height].every((value) => Number.isSafeInteger(value) && value > 0);
  if (!isSize(original)) {
    return false;
  }
  const size = image.getAttribute('c2c:size') as ImageSize | '' | null;
  // SI is cropped to 200x200, no size is the original (v6_images)
  const shown = size === 'SI' ? { width: 200, height: 200 } : size ? getThumbnailSize(original, size) : original;
  // a very thin image may round to 0 px
  if (!isSize(shown)) {
    return false;
  }
  // the bounds of the CSS (max-width: 100%, height: auto) keep the ratio
  image.width = shown.width;
  image.height = shown.height;
  if (size === 'MI') {
    // a medium image fits in min(400px, 25vw) both ways (styles below): bound its longer side, the other one follows
    // the ratio (bounding both would squash it)
    const bound = `min(${Math.max(shown.width, shown.height)}px, 400px, 25vw)`;
    image.style.aspectRatio = `${shown.width} / ${shown.height}`;
    if (shown.width >= shown.height) {
      image.style.width = bound;
      image.style.height = 'auto';
    } else {
      image.style.height = bound;
      image.style.width = 'auto';
    }
  }
  return true;
}

function computeImages(images: Iterable<EmbeddedImage>) {
  for (const image of images) {
    // with its file name when known: the viewer then loads it from the media server, as the gallery's
    const embedded = getEmbeddedImage(image);
    const document_id = embedded.document_id;
    image.c2cExtrapoledDocument = {
      ...embedded,
      locales: [{ title: '...' }],
      available_langs: [$language.current!],
      type: 'i',
    };

    image.addEventListener('click', () => {
      $imageViewer.show(image.c2cExtrapoledDocument);
    });

    const urls = {
      url: image.getAttribute('c2c:url'),
      urlProxy: image.getAttribute('c2c:url-proxy')!,
    };
    const parent = image.parentNode!;
    const picture = document.createElement('picture');

    // Until all images are migrated only images uploaded after a given timestamp
    // or with an id greater than a given one have their AVIF versions (no WebP: c2corg/c2c_images#1160).
    // Original images (no size) have no modern versions.
    if (
      config.urls.modernThumbnailsId &&
      document_id > config.urls.modernThumbnailsId &&
      image.getAttribute('c2c:size')
    ) {
      const avif = document.createElement('source');
      avif.setAttribute('type', 'image/avif');
      avif.setAttribute('srcset', getEmbeddedImageUrl(urls, 'avif'));
      picture.appendChild(avif);
      // the AVIF image may be missing (just uploaded, or never built): the basic one
      image.addEventListener('error', () => fallBackToBasicImage(image), { once: true });
    }
    picture.appendChild(image);
    parent.appendChild(picture);

    // Some documents embed hundreds of images (each one being a request to the API
    // image proxy when the direct media url is not known): only load them when they get
    // close to the viewport.
    // loading must be set before src, and the image needs a size while it is loading,
    // otherwise all the 0x0 images are considered in the viewport and loaded at once:
    // its own, when known, else a placeholder size (is-loading)
    if (!reserveImageSpace(image)) {
      image.classList.add('is-loading');
    }
    const onLoaded = () => image.classList.remove('is-loading');
    image.addEventListener('load', onLoaded, { once: true });
    image.addEventListener('error', onLoaded, { once: true });
    image.loading = 'lazy';
    image.decoding = 'async';
    image.src = getEmbeddedImageUrl(urls);

    $imageViewer.push(image.c2cExtrapoledDocument);
  }
}

/** Gives the links to documents their address; the documents they lead to, for their previews */
function computeAnchors(anchors: Iterable<HTMLAnchorElement>): Map<HTMLAnchorElement, LinkTarget> {
  const targets = new Map<HTMLAnchorElement, LinkTarget>();
  for (const anchor of anchors) {
    const attribute = (name: string) => anchor.attributes.getNamedItem(name)?.value;

    let resolved: ReturnType<typeof router.resolve>;
    try {
      resolved = router.resolve({
        name: attribute('c2c:document-type')!.slice(0, -1),
        params: {
          id: parseInt(attribute('c2c:document-id')!, 10),
          lang: attribute('c2c:lang') ?? null,
          title: attribute('c2c:slug') ?? null,
        },
        hash: attribute('c2c:anchor') ? '#' + attribute('c2c:anchor') : undefined,
      });
    } catch {
      // a type the site does not know ([[parkings/12|…]] of v5, a typo) and an id the API did not find: no page to
      // lead to, the next links are built all the same
      continue;
    }
    const { fullPath, href } = resolved;

    anchor.href = href;
    anchor.addEventListener('click', (e) => {
      if (guardEvent(e)) {
        router.push(fullPath);
      }
    });
    targets.set(anchor, {
      documentType: resolved.name as string,
      id: Number(resolved.params.id),
      lang: attribute('c2c:lang') ?? $language.current!,
      path: fullPath,
    });
  }
  return targets;
}

watch(
  () => props.content,
  () => void compute()
);

// the marks arrive after the text, or change with the document
if (linkMarks) {
  watch(linkMarks, applyLinkMarks);
}

onMounted(() => {
  void compute();
  window.addEventListener('beforeprint', loadAllImages);
});

onBeforeUnmount(() => {
  window.removeEventListener('beforeprint', loadAllImages);
  stopCardRows();
});

// its links are out of the page then
onUnmounted(closeGoneLinkPreview);
</script>

<style>
@import '@/assets/css/media.css';

/* Not scoped syle, because CSS selector are not explicitly present in template */
.markdown-content {
  /*
   * a word wider than the text (a long address, a long name) breaks onto the next line instead of overflowing; not
   * anywhere, which would also shrink the columns of the tables (L# tables) down to their widest letter
   */
  overflow-wrap: break-word;

  &:not(:last-child) {
    margin-bottom: 1.5rem;
  }

  h3 {
    font-size: 1.5rem !important;
    margin-bottom: 0.5em !important;
    border-bottom: 1px solid var(--c2c-grey-lightest);
  }
  h4 {
    font-size: 1.1rem !important;
    margin-bottom: 0.25em !important;
  }
  h5 {
    font-size: 1rem !important;
    margin-bottom: 0.25em !important;
  }
  hr {
    margin: 1rem 0 !important;
  }
}

/* after a link to a copy of the Wayback Machine (archive-links.ts) */
.archive-tag {
  display: inline-block;
  margin-left: 0.3em;
  padding: 0 0.45em;
  border-radius: 4px;
  background: var(--c2c-grey-lightest);
  color: var(--c2c-grey-dark);
  font-size: 0.75em;
  line-height: 1.6;
  white-space: nowrap;
  vertical-align: 0.1em;
}

/* the mark of a link that needs a look, for the moderators (link-marks.ts) */
a.link-mark {
  margin-left: 0.3em;
  height: 1.6em;
  vertical-align: baseline;
  text-decoration: none;

  /* its address holds the address of the link (?q=https://...): not an external link (external-links.css) */
  &::after {
    content: none !important;
  }

  @media print {
    display: none !important;
  }
}

/* the layout blocks (layout-blocks.ts) */
div[c2c\:role='columns'] {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(18rem, 100%), 1fr));
  gap: 1.5rem;
  margin-bottom: 1rem;
}

/* the cards: a grid, or a row that scrolls when they do not fit on one line (layout-blocks.ts) */
.markdown-cards {
  position: relative;
  margin-bottom: 1rem;
}

div[c2c\:role='cards'] {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(16rem, 100%), 1fr));
  gap: 0.75rem;

  &.is-scrolling {
    grid-template-columns: none;
    grid-auto-flow: column;
    grid-auto-columns: calc((100% - (var(--markdown-cards-shown) - 1) * 0.75rem) / var(--markdown-cards-shown));
    overflow-x: auto;
    overscroll-behavior-x: contain;
    scroll-snap-type: x mandatory;
    /* the room of the shadows of the cards, which the scrolling would cut */
    margin: -0.5rem;
    padding: 0.5rem;
    scroll-padding: 0.5rem;
    scrollbar-width: none;

    &::-webkit-scrollbar {
      display: none;
    }

    > .markdown-card {
      scroll-snap-align: start;
    }
  }
}

/* round, white and shadowed, as the icons of the activities: blue under the mouse */
.markdown-cards-previous,
.markdown-cards-next {
  position: absolute;
  z-index: 2;
  top: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 2.75rem;
  height: 2.75rem;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: var(--app-surface);
  box-shadow: 0 2px 8px rgb(0 0 0 / 25%);
  color: var(--c2c-grey-darker);
  cursor: pointer;
  transform: translateY(-50%);
  transition:
    background-color 0.15s,
    color 0.15s;

  svg {
    height: 1.1rem;
  }

  &:hover,
  &:focus-visible {
    background: var(--c2c-primary);
    color: var(--c2c-white);
  }

  &[hidden] {
    display: none;
  }

  @media print {
    display: none;
  }
}

.markdown-cards-previous {
  left: -0.5rem;
}

.markdown-cards-next {
  right: -0.5rem;
}

.markdown-card {
  position: relative;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-radius: var(--c2c-radius, 6px);
  background: var(--c2c-white, #fff);
  box-shadow: 0 1px 3px rgb(0 0 0 / 12%);
  transition: box-shadow 0.15s;

  &:hover,
  &:focus-within {
    box-shadow: 0 3px 10px rgb(0 0 0 / 18%);
  }
}

/* the cards of the films and events to look at: the image of the video, else the icon of the kind. 16/9 as the photos
   of the other cards: the image of a video (4/3, black bands) is cut, not the box stretched to it */
.markdown-card-thumbnail {
  display: flex;
  overflow: hidden;
  align-items: center;
  justify-content: center;
  height: auto;
  aspect-ratio: 16 / 9;
  background: var(--c2c-primary-light);
  color: var(--c2c-primary);
  font-size: 2.5rem;

  svg {
    height: 1em;
  }

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  &.has-image {
    position: relative;
    z-index: 1;
    cursor: pointer;

    /* a YouTube image is 4/3 with black bands as high as the 16/9 cuts: their blurred edge showed as a dark line */
    img {
      transform: scale(1.04);
    }

    /* the play mark over the image */
    &::after {
      content: '';
      position: absolute;
      top: 50%;
      left: 50%;
      width: 3.5rem;
      height: 3.5rem;
      border-radius: 50%;
      transform: translate(-50%, -50%);
      background: rgb(0 0 0 / 60%);
    }

    &::before {
      content: '';
      position: absolute;
      z-index: 1;
      top: 50%;
      left: 50%;
      border-style: solid;
      border-width: 0.7rem 0 0.7rem 1.2rem;
      border-color: transparent transparent transparent var(--c2c-white);
      transform: translate(-35%, -50%);
    }
  }
}

/* the photo of the document of a card (DocumentPreviewCard.vue), else the icon of its type */
.markdown-card-photo {
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  aspect-ratio: 16 / 9;
  background: var(--c2c-grey-lightest);

  /* the thumbnail is a picture around its image: both fill the band */
  picture,
  img {
    display: block;
    width: 100%;
    height: 100%;
  }

  img {
    object-fit: cover;
  }
}

/* the image of a video plays it: no button of its own */
.markdown-card:has(.markdown-card-thumbnail.has-image) .video-play {
  display: none;
}

/* the video plays in the card, in place of its image */
.markdown-card:has(.video-player) .markdown-card-thumbnail {
  display: none;
}

.markdown-card-title .video-player {
  margin-top: 0.5rem;
}

.markdown-card-body {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  padding: 0.75rem 1rem;
}

.markdown-card-title {
  font-weight: 600;

  /* the title and the facts of the document on two lines at most, the description on three: the cards of a row keep
     the same shape */
  > a {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }

  /* the whole card leads where its link does; a video plays with its own button, over it */
  > a:not([c2c\:role='video'])::before {
    content: '';
    position: absolute;
    inset: 0;
  }
}

.markdown-card-body:has(.document-preview-card-facts) .markdown-card-title > a {
  -webkit-line-clamp: 1;
  line-clamp: 1;
}

/* the description the author wrote: under the facts of the document, where its summary would be */
.markdown-card-description {
  display: -webkit-box;
  order: 1;
  overflow: hidden;
  font-size: 0.9rem;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  line-clamp: 3;
}

/* the lines of a card are spaced by its body: not the margin of the paragraphs of a text (.content p), an empty line */
.markdown-card .markdown-card-body > p:not(:last-child) {
  margin-bottom: 0;
}

/* over the link of the whole card: the other links of the line, the marks of the moderators, the play button */
.markdown-card-description a,
.markdown-card-title > :not(a) {
  position: relative;
  z-index: 1;
}

div[c2c\:role='tabs'] {
  margin-bottom: 1rem;
}

.markdown-tablist {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  margin-bottom: 0.75rem;
  border-bottom: 2px solid var(--c2c-grey-lighter);
}

.markdown-tab {
  margin-bottom: -2px;
  padding: 0.5rem 1rem;
  border: none;
  border-bottom: 2px solid transparent;
  background: none;
  color: var(--c2c-grey-darker);
  font: inherit;
  font-weight: 600;
  cursor: pointer;

  &[aria-selected='true'] {
    border-bottom-color: var(--c2c-primary);
    color: var(--c2c-primary);
  }
}

span[c2c\:role='header-emphasis'] {
  font-size: 80%;
  font-style: italic;
}

img[c2c\:role='emoji'] {
  width: 1.43em;
  height: 1.43em;
  vertical-align: bottom;
}

figure[c2c\:role='embedded-figure'] {
  border-radius: 4px;
  border: 1px solid var(--c2c-grey-lighter);
  padding: 0.5rem;
  background: var(--c2c-white);
  max-width: 100%;
  display: table;

  img {
    cursor: pointer;
  }

  /* placeholder size while the lazy image is not loaded */
  img.is-loading {
    min-width: 100px;
    min-height: 100px;
  }
}

/* small image */
/* SI is a 200*200 image, no need to specify anything */
/* figure[c2c\:size=SI]{ */

/* } */

/* medium image */
figure[c2c\:size='MI'] {
  max-width: min(400px, 25vw);
  max-height: min(400px, 25vw);

  img {
    max-width: min(400px, 25vw);
    max-height: min(400px, 25vw);
  }
}

/* big image */
/* figure[c2c\:size=BI]{ */

/* } */

/* original size image */
/* TODO MARKDOWN PARSER HAS TO EXPOSE THIS EXPLICTLY */
/* figure[c2c\:size=OI]{ */

/* } */

figure[c2c\:position='right'] {
  float: right;
  clear: right;
  margin-right: 0 !important;
  z-index: 1;
  position: relative;
}

figure[c2c\:position='left'] {
  float: left;
  clear: left;
  margin-left: 0 !important;
  z-index: 1;
  position: relative;
}

figure[c2c\:position='center'] {
  margin-left: auto !important;
  margin-right: auto !important;
  clear: both;
}

figure[c2c\:position='inline'] {
  margin-right: 0 !important;
  margin-left: 0 !important;
  /* well, no :( */
  /* display: inline-block; */
}

table[c2c\:role='ltag'] {
  width: auto !important; /* on prod, bulma CSS is after this CSS ?? */

  .pitch {
    font-weight: bold;
  }
}

div[c2c\:role='info'],
div[c2c\:role='warning'],
div[c2c\:role='danger'] {
  overflow: hidden;
}

/* the play button after the link of a video (video-links.ts) */
.video-play {
  display: inline-block;
  padding: 0 0.45em;
  border: 0;
  border-radius: 3px;
  background: var(--c2c-grey-dark);
  color: var(--c2c-white);
  font: inherit;
  font-size: 0.75em;
  font-weight: 600;
  line-height: 1.6;
  vertical-align: 0.1em;
  white-space: nowrap;
  cursor: pointer;

  &:hover {
    background: var(--c2c-grey-darker);
  }
}

/* the author and the site of a video, after its play button */
.video-credit {
  color: var(--c2c-grey);
}

/*
 * the box of a video, its thumbnail or its player: the shape of the video (--video-shape, width / height, video-links.ts)
 * or 16:9, at most 560 px wide and 70 % of the screen high (a vertical video)
 */
.video-thumbnail,
.video-player iframe {
  width: min(560px, 100%, calc(70vh * var(--video-shape, 16 / 9)));
  max-width: 100%;
  aspect-ratio: var(--video-shape, 16 / 9);
}

/* the thumbnail of a [video] alone on its line, in a personal document: under its link, the player in its place */
.video-thumbnail {
  position: relative;
  display: block;
  margin: 0 auto 0.4em;
  padding: 0;
  border: 0;
  border-radius: 4px;
  overflow: hidden;
  background: var(--c2c-grey-lighter);
  cursor: pointer;

  img {
    display: block;
    width: 100%;
    height: 100%;
    /* the 4:3 thumbnails of YouTube have black bands (or the sides of a Short, blurred) */
    object-fit: cover;
  }

  .video-thumbnail-play {
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    padding: 0.2em 0.8em;
    border-radius: 6px;
    background: rgb(0 0 0 / 70%);
    color: var(--c2c-white);
    font-size: 1.5em;
    line-height: 1.4;
  }

  .video-thumbnail-duration {
    position: absolute;
    right: 0.5em;
    bottom: 0.5em;
    padding: 0 0.4em;
    border-radius: 3px;
    background: rgb(0 0 0 / 75%);
    color: var(--c2c-white);
    font-size: 0.8em;
    font-weight: 600;
    line-height: 1.6;
  }

  &:hover .video-thumbnail-play {
    background: rgb(0 0 0 / 85%);
  }
}

.video-playing > .video-thumbnail {
  display: none;
}

/* a video shown by its thumbnail: the link, its author and site under it, centred as a caption */
.video-embed {
  text-align: center;

  .video-player {
    margin: 0 0 0.4em;
  }
}

/* a thumbnail plays the video, which then has the controls of its site: no play button beside its link */
.video-embed .video-play {
  display: none;
}

/* the player, added under the paragraph of the link on a click */
.video-player {
  margin: 0.5em 0 1em;
  text-align: center;

  iframe {
    height: auto;
    border: 0;
  }
}

@media screen and (--c2c-max-tablet) {
  table[c2c\:role='ltag'] {
    tr {
      display: flex;
      flex-flow: row wrap;
      padding: 0.4em 0 0.5em;

      &:not(:last-child) {
        border-bottom: 1px solid #d0d0d0;
      }
    }

    td,
    th {
      border: 0;
      padding-top: 0;
      padding-bottom: 0;
    }
  }
}

@media print {
  .markdown-content {
    &:not(:last-child) {
      margin-bottom: 0.5rem !important;
    }

    h3 {
      font-size: 1.2rem !important;
      margin-bottom: 0.25em !important;
    }
  }
}
</style>
