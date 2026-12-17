/**
 * The videos of YouTube, Vimeo and Dailymotion in the texts.
 *
 * The API cooks every link to a video (v6_api #2978) as:
 *
 *     <a href="https://www.youtube.com/watch?v=ID&t=90" c2c:role="video" c2c:provider="youtube"
 *        c2c:video-id="ID" c2c:start="90" c2c:form="embed|link">…</a>
 *
 * Before it, a `[video]` was cooked as a player, `<div c2c:role="video"><iframe src="//www.youtube.com/embed/ID">`: the
 * sanitizer turns it into the same link (see linkOfEmbed), before the page gets it.
 *
 * A link of a video gets a play button (see addPlayButtons); the player, an iframe of the site of the video, is only
 * added when the reader clicks it. Nothing is asked of the site of the video while a page is read: the readers' privacy
 * (no cookie, tracker or address sent to YouTube...), and a video of somebody else does not look like content of the
 * site, under its licence.
 */

export type VideoProvider = 'youtube' | 'vimeo' | 'dailymotion';

export interface VideoRef {
  provider: VideoProvider;
  /** The id on its site; for an unlisted video of Vimeo, with its hash (123456/abcdef) */
  videoId: string;
  /** Where it starts, in seconds */
  start?: number;
}

const VIDEO_ID_RE: Record<VideoProvider, RegExp> = {
  youtube: /^[A-Za-z0-9_-]{11}$/,
  vimeo: /^\d+(\/[0-9a-f]{6,20})?$/,
  dailymotion: /^[A-Za-z0-9]+$/,
};

function isProvider(value: string | null): value is VideoProvider {
  return value === 'youtube' || value === 'vimeo' || value === 'dailymotion';
}

function startOf(value: string | null | undefined): number | undefined {
  const start = Number(value);
  return Number.isSafeInteger(start) && start > 0 ? start : undefined;
}

/** The video of a link cooked by the API (a[c2c:role=video]), or null. */
export function readVideoLink(link: Element): VideoRef | null {
  const provider = link.getAttribute('c2c:provider');
  const videoId = link.getAttribute('c2c:video-id') ?? '';
  // raw HTML of a text may carry these attributes too, with any value: they build the address of the player
  if (link.getAttribute('c2c:role') !== 'video' || !isProvider(provider) || !VIDEO_ID_RE[provider].test(videoId)) {
    return null;
  }
  return { provider, videoId, start: startOf(link.getAttribute('c2c:start')) };
}

/** The video of the player of an old cooked text (`//www.youtube.com/embed/ID`...), or null. */
export function parseEmbedSrc(src: string): VideoRef | null {
  let url: URL;
  try {
    url = new URL(src, 'https://www.camptocamp.org');
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return null;
  }
  const host = url.hostname.toLowerCase();
  let match: RegExpMatchArray | null;
  let ref: VideoRef | null = null;
  if (['www.youtube.com', 'youtube.com', 'www.youtube-nocookie.com'].includes(host)) {
    match = url.pathname.match(/^\/embed\/([^/]+)$/);
    ref = match && { provider: 'youtube', videoId: match[1], start: startOf(url.searchParams.get('start')) };
  } else if (host === 'player.vimeo.com') {
    match = url.pathname.match(/^\/video\/(\d+)$/);
    const hash = url.searchParams.get('h');
    ref = match && { provider: 'vimeo', videoId: hash ? `${match[1]}/${hash}` : match[1] };
  } else if (host === 'www.dailymotion.com') {
    match = url.pathname.match(/^\/embed\/video\/([^/]+)$/);
    ref = match && { provider: 'dailymotion', videoId: match[1], start: startOf(url.searchParams.get('start')) };
  }
  return ref && VIDEO_ID_RE[ref.provider].test(ref.videoId) ? ref : null;
}

/** The address of a video on its site, as the API writes it: nothing but where it starts. */
export function canonicalUrl({ provider, videoId, start }: VideoRef): string {
  if (provider === 'youtube') {
    return `https://www.youtube.com/watch?v=${videoId}${start ? `&t=${start}` : ''}`;
  }
  if (provider === 'vimeo') {
    return `https://vimeo.com/${videoId}${start ? `#t=${start}s` : ''}`;
  }
  return `https://www.dailymotion.com/video/${videoId}${start ? `?start=${start}` : ''}`;
}

/** The address of the player of a video, which starts playing: YouTube without its cookies, Vimeo without tracking. */
export function playerUrl({ provider, videoId, start }: VideoRef): string {
  if (provider === 'youtube') {
    return `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1${start ? `&start=${start}` : ''}`;
  }
  if (provider === 'vimeo') {
    const [id, hash] = videoId.split('/');
    return `https://player.vimeo.com/video/${id}?autoplay=1&dnt=1${hash ? `&h=${hash}` : ''}${start ? `#t=${start}s` : ''}`;
  }
  return `https://www.dailymotion.com/embed/video/${videoId}?autoplay=1${start ? `&start=${start}` : ''}`;
}

const SITE_NAMES: Record<VideoProvider, string> = { youtube: 'YouTube', vimeo: 'Vimeo', dailymotion: 'Dailymotion' };

// the sites whose videos play on the site only, in a new tab: Dailymotion refuses its players without a Player ID
// of a paid account (403 "Forbidden"), even the one its oEmbed gives (geo.dailymotion.com/player.html?video=)
const PLAYS_ON_ITS_SITE: ReadonlySet<VideoProvider> = new Set(['dailymotion']);

/** Whether a video opens on its site, in a new tab, instead of playing here */
export function playsOnItsSite(ref: VideoRef): boolean {
  return PLAYS_ON_ITS_SITE.has(ref.provider);
}

// after the play button of a video that opens on its site
const NEW_TAB_MARK = ' ↗';

/** The link of a video, as the API cooks it. */
export function videoLink(document: Document, ref: VideoRef, form: 'embed' | 'link'): HTMLAnchorElement {
  const link = document.createElement('a');
  const address = canonicalUrl(ref);
  link.href = address;
  link.setAttribute('c2c:role', 'video');
  link.setAttribute('c2c:provider', ref.provider);
  link.setAttribute('c2c:video-id', ref.videoId);
  if (ref.start) {
    link.setAttribute('c2c:start', String(ref.start));
  }
  link.setAttribute('c2c:form', form);
  link.textContent = address;
  return link;
}

/**
 * Turns the players of an old cooked text into links of their video, in a sanitized tree not in a page yet (its iframes
 * load nothing): `<div c2c:role="video"><iframe>` becomes `<p><a c2c:role="video" c2c:form="embed">`, any other iframe
 * a link too, or nothing for another site.
 */
export function linkOfEmbed(root: Element): void {
  for (const iframe of root.querySelectorAll('iframe')) {
    const ref = parseEmbedSrc(iframe.getAttribute('src') ?? '');
    const wrapper = iframe.parentElement;
    if (!ref) {
      iframe.remove();
    } else if (wrapper && wrapper !== root && wrapper.matches('div[c2c\\:role=video]')) {
      const paragraph = root.ownerDocument.createElement('p');
      paragraph.append(videoLink(root.ownerDocument, ref, 'embed'));
      wrapper.replaceWith(paragraph);
    } else {
      iframe.replaceWith(videoLink(root.ownerDocument, ref, 'link'));
    }
  }
  // an empty wrapper (its iframe removed)
  for (const wrapper of root.querySelectorAll('div[c2c\\:role=video]')) {
    if (!wrapper.querySelector('a[c2c\\:role=video]')) {
      wrapper.remove();
    }
  }
}

export interface PlayLabels {
  play: string;
  close: string;
  /** The title of the player (for screen readers), from the text of the link */
  player: (title: string) => string;
  /** The tooltip of the button of a video that opens on its site, in a new tab (Dailymotion) */
  watchOn?: (site: string) => string;
}

export interface PlayOptions {
  /**
   * The address of the thumbnail of a video, `provider:id`, through the API (GET /videos/thumbnail): read on a click
   * for the shape of the player (see shapes)
   */
  thumbnailUrl?: (key: string) => string;
}

// the shape of the videos, width / height, `provider:id`: as the API gives it (GET /videos, from the site of the
// video), else from their thumbnail, which mostly has the shape of the video on Vimeo and Dailymotion. YouTube gives
// none and serves 4:3 thumbnails whatever the video (a Short too): its videos keep the 16:9 of the styles
// (Markdown.vue). Read by the styles as --video-shape.
const shapes = new Map<string, number>();
// the videos whose shape the API gave: a thumbnail does not change it
const givenShapes = new Set<string>();
// a thumbnail of a stranger shape is no shape (a banner, a pixel)
const MIN_SHAPE = 0.3;
const MAX_SHAPE = 4;

function hasShapedThumbnail(ref: VideoRef): boolean {
  return ref.provider !== 'youtube';
}

/** The shape of a loaded thumbnail, if one of a video */
function shapeOf(image: HTMLImageElement): number | undefined {
  const { naturalWidth: width, naturalHeight: height } = image;
  return width && height ? validShape(width / height) : undefined;
}

function validShape(shape: number | null | undefined): number | undefined {
  return shape && shape >= MIN_SHAPE && shape <= MAX_SHAPE ? shape : undefined;
}

/** Gives a box (thumbnail, player) the shape of its video */
function setShape(box: HTMLElement, shape: number): void {
  box.style.setProperty('--video-shape', String(Math.round(shape * 10000) / 10000));
}

/** Loads the thumbnail of a video, through the API, for its shape */
function measureShape(key: string, url: string, done: (shape: number) => void): void {
  const image = new Image();
  image.addEventListener(
    'load',
    () => {
      const shape = shapeOf(image);
      if (shape && !givenShapes.has(key)) {
        shapes.set(key, shape);
        done(shape);
      }
    },
    { once: true }
  );
  image.src = url;
}

// what the player of the site of the video may do: allow-scripts and allow-same-origin are required by its own code,
// allow-presentation for full screen. Notably missing: allow-top-navigation, allow-popups, allow-forms...
const PLAYER_SANDBOX = 'allow-scripts allow-same-origin allow-presentation';

/** The block the player of a link goes after: its paragraph, list item, cell... */
function blockOf(link: Element, container: Element): Element {
  const block = link.parentElement?.closest('p, li, td, th, dd, dt, h1, h2, h3, h4, h5, h6');
  return block && block !== container && container.contains(block) ? block : link;
}

function player(ref: VideoRef, title: string): HTMLDivElement {
  const box = document.createElement('div');
  box.className = 'video-player no-print';
  const iframe = document.createElement('iframe');
  iframe.src = playerUrl(ref);
  iframe.title = title;
  iframe.setAttribute('sandbox', PLAYER_SANDBOX);
  iframe.setAttribute('allow', 'autoplay; fullscreen; picture-in-picture; encrypted-media');
  iframe.setAttribute('allowfullscreen', 'true');
  // YouTube refuses to play without the address of the page (its error 153)
  iframe.referrerPolicy = 'strict-origin-when-cross-origin';
  box.append(iframe);
  return box;
}

// the thumbnail of each link that has one (addThumbnails)
const thumbnails = new WeakMap<Element, HTMLButtonElement>();

// the play button of each link: other marks may come between them (link-marks.ts)
const playButtons = new WeakMap<Element, HTMLButtonElement>();

// the player open of each link, if any
const players = new WeakMap<Element, HTMLDivElement>();

/** The play button of the link of a video (addPlayButtons), if any */
export function playButtonOf(link: Element): HTMLButtonElement | undefined {
  return playButtons.get(link);
}

/**
 * Adds a play button after each link of a video of a container: a click opens the player under the paragraph of the
 * link, a second one closes it.
 */
export function addPlayButtons(container: Element, labels: PlayLabels, options: PlayOptions = {}): void {
  for (const link of container.querySelectorAll<HTMLAnchorElement>('a[c2c\\:role=video]')) {
    const ref = readVideoLink(link);
    if (!ref || playButtons.has(link)) {
      continue;
    }
    // the link leads to the video it plays and is credited with, whatever address raw HTML gave it
    link.href = canonicalUrl(ref);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'video-play no-print';
    button.setAttribute('aria-expanded', 'false');
    // "▶ play", or the duration once known (applyCredits)
    button.dataset.play = `▶ ${labels.play}`;
    if (playsOnItsSite(ref)) {
      // no player here: its site, in a new tab (the thumbnail too, which clicks the button)
      button.removeAttribute('aria-expanded');
      button.dataset.away = NEW_TAB_MARK;
      button.dataset.play += NEW_TAB_MARK;
      button.textContent = button.dataset.play;
      if (labels.watchOn) {
        button.title = labels.watchOn(SITE_NAMES[ref.provider]);
      }
      button.addEventListener('click', () => window.open(link.href, '_blank', 'noopener,noreferrer'));
      link.after(' ', button);
      playButtons.set(link, button);
      continue;
    }
    const showPlay = () => (button.textContent = button.dataset.play!);
    showPlay();

    let opened: HTMLDivElement | null = null;
    button.addEventListener('click', () => {
      // the thumbnail of the video, if any (addThumbnails), is hidden while it plays in its place
      const block = blockOf(link, container);
      if (opened) {
        opened.remove();
        opened = null;
        players.delete(link);
        showPlay();
        button.setAttribute('aria-expanded', 'false');
        block.classList.remove('video-playing');
        return;
      }
      opened = player(ref, labels.player(link.textContent?.trim() ?? ''));
      // the shape of the video, once known: from its thumbnail shown (addThumbnails), else asked now
      const key = videoKey(ref);
      const known = shapes.get(key);
      const box = opened;
      if (known) {
        setShape(box, known);
      } else if (options.thumbnailUrl && hasShapedThumbnail(ref)) {
        measureShape(key, options.thumbnailUrl(key), (shape) => setShape(box, shape));
      }
      // in place of the thumbnail (above its link, as a caption), else under the paragraph
      const thumbnail = thumbnails.get(link);
      if (thumbnail) {
        thumbnail.after(opened);
      } else {
        block.after(opened);
      }
      players.set(link, opened);
      block.classList.add('video-playing');
      button.textContent = `■ ${labels.close}`;
      button.setAttribute('aria-expanded', 'true');
    });
    link.after(' ', button);
    playButtons.set(link, button);
  }
}

export interface ThumbnailOptions {
  /** The address of the thumbnail of a video, `provider:id`, through the API (GET /videos/thumbnail) */
  url: (key: string) => string;
  /** The name of the thumbnail button (for screen readers), from the text of the link */
  label: (title: string) => string;
}

/**
 * Adds the thumbnail of its video under a `[video]` alone on its line (c2c:form="embed", after addPlayButtons): a click
 * plays the video in its place. For the personal documents only (outings...): their author chose to show the video,
 * where a collaborative document only links to it (the licence of the site is not the one of the video).
 *
 * The image comes through the API, as the site serves it: the browser asks nothing of the site of the video. A video
 * without one (removed, private, not checked yet) keeps its link alone.
 */
/** Takes the thumbnail of a link off: its play button is shown again (with the link alone) */
function removeThumbnail(link: Element): void {
  const thumbnail = thumbnails.get(link);
  thumbnail?.parentElement?.classList.remove('video-embed');
  thumbnail?.remove();
  thumbnails.delete(link);
}

export function addThumbnails(container: Element, options: ThumbnailOptions): void {
  for (const link of container.querySelectorAll<HTMLAnchorElement>('a[c2c\\:role=video][c2c\\:form=embed]')) {
    const ref = readVideoLink(link);
    const block = link.parentElement;
    const button = playButtons.get(link);
    if (
      !ref ||
      !block ||
      block.tagName !== 'P' ||
      block === container ||
      // not in a list or a table, even in a paragraph of it
      block.parentElement?.closest('li, td, th, dd, dt') ||
      !button ||
      block.querySelector('.video-thumbnail') ||
      !isAlone(link, block)
    ) {
      continue;
    }
    const thumbnail = document.createElement('button');
    thumbnail.type = 'button';
    thumbnail.className = 'video-thumbnail no-print';
    thumbnail.setAttribute('aria-label', options.label(link.textContent?.trim() ?? ''));
    const image = document.createElement('img');
    image.alt = '';
    image.loading = 'lazy';
    image.decoding = 'async';
    // no thumbnail (404): the link alone, with its play button
    image.addEventListener('error', () => removeThumbnail(link), { once: true });
    // the shape of the video, for the thumbnail and its player
    image.addEventListener(
      'load',
      () => {
        const key = videoKey(ref);
        const shape = hasShapedThumbnail(ref) ? shapeOf(image) : undefined;
        if (shape && !givenShapes.has(key)) {
          shapes.set(key, shape);
          setShape(thumbnail, shape);
        }
      },
      { once: true }
    );
    image.src = options.url(videoKey(ref));
    const mark = document.createElement('span');
    mark.className = 'video-thumbnail-play';
    mark.setAttribute('aria-hidden', 'true');
    mark.textContent = '▶';
    // the duration, once known (applyCredits)
    const duration = document.createElement('span');
    duration.className = 'video-thumbnail-duration';
    duration.hidden = true;
    thumbnail.append(image, mark, duration);
    thumbnail.addEventListener('click', () => button.click());
    if (button.title) {
      // opens the site of the video (Dailymotion)
      thumbnail.title = button.title;
    }
    // above the link, which reads as its caption (centred: styles of Markdown.vue)
    block.prepend(thumbnail);
    // no player open yet: a class of the text (raw HTML) would hide the thumbnail
    block.classList.remove('video-playing');
    // the thumbnail plays the video, which then has the controls of its site: the play button is hidden (styles of
    // Markdown.vue)
    block.classList.add('video-embed');
    thumbnails.set(link, thumbnail);
  }
}

/** `provider:id`, as GET /videos takes it */
export function videoKey({ provider, videoId }: VideoRef): string {
  return `${provider}:${videoId}`;
}

/** The videos of the links of a container, each once */
export function videoKeys(container: Element): string[] {
  const keys = new Set<string>();
  for (const link of container.querySelectorAll('a[c2c\\:role=video]')) {
    const ref = readVideoLink(link);
    if (ref) {
      keys.add(videoKey(ref));
    }
  }
  return [...keys];
}

/** What the API says of a video (GET /videos) */
export interface VideoCredit {
  provider: string;
  video_id: string;
  status: string;
  title?: string | null;
  author_name?: string | null;
  author_url?: string | null;
  duration?: number | null;
  /** Width / height (`0.5625`: vertical, 9:16); none for YouTube */
  aspect_ratio?: number | null;
}

export interface CreditLabels {
  /** After a video its site removed */
  gone: string;
  /** After a video private, or that its site does not let others play */
  restricted: string;
}

function normalized(text: string): string {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[\s()[\].,:;!?«»"'-]+/g, ' ')
    .trim();
}

/** Whether the text of a link is its address (a bare URL, [video]): the title replaces it */
function isAddress(text: string, href: string): boolean {
  const trimmed = text.trim();
  return trimmed === href || /^(https?:\/\/|www\.)\S+$/i.test(trimmed);
}

/** `1:58`, `1:02:03` */
export function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = String(seconds % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** The text around a link (its block), without the link and what was added to it */
// what this module and link-marks.ts add to a paragraph
const ADDED = '.video-play, .video-credit, .video-thumbnail, .link-mark';

/** Whether a link is alone in its paragraph: nothing else but spaces and line breaks (an image is something) */
function isAlone(link: Element, block: Element): boolean {
  const copy = withoutLink(link, block);
  return [...copy.childNodes].every((node) =>
    node.nodeType === Node.TEXT_NODE ? !node.textContent?.trim() : node.nodeName === 'BR'
  );
}

function textAround(link: Element, block: Element): string {
  return normalized(withoutLink(link, block).textContent ?? '');
}

/** A copy of a paragraph without a link and without what was added to it */
function withoutLink(link: Element, block: Element): Element {
  const copy = block.cloneNode(true) as Element;
  // the link first: the marks added are links too, and would shift its index
  const index = [...block.querySelectorAll('a')].indexOf(link as HTMLAnchorElement);
  copy.querySelectorAll('a')[index]?.remove();
  for (const added of copy.querySelectorAll(ADDED)) {
    added.remove();
  }
  return copy;
}

/**
 * Shows what the site of each video of a container says of it (GET /videos), next to its link:
 *
 * - The title in place of the address, when the link shows its address (a bare URL, a [video]); a tooltip otherwise;
 * - After the play button, the author and the site, unless the text already says them (a link to the author's page, their
 *   name, the name of the site);
 * - The duration in the play button (Vimeo, Dailymotion: YouTube does not give it);
 * - The shape of the video to its thumbnail and its player (Vimeo, Dailymotion), whatever the shape of its thumbnail;
 * - No play button for a video removed or not playable here, and a word saying so.
 *
 * A video the API does not know, or not checked yet, stays as it is: its address, "▶ play".
 */
export function applyCredits(container: Element, credits: VideoCredit[], labels: CreditLabels): void {
  const byKey = new Map(credits.map((credit) => [`${credit.provider}:${credit.video_id}`, credit]));
  for (const link of container.querySelectorAll<HTMLAnchorElement>('a[c2c\\:role=video]')) {
    const ref = readVideoLink(link);
    const credit = ref && byKey.get(videoKey(ref));
    if (!ref || !credit || link.dataset.credited) {
      continue;
    }
    link.dataset.credited = 'true';
    const button = playButtons.get(link) ?? null;
    const block = link.parentElement?.closest('p, li, td, th, dd, dt, h1, h2, h3, h4, h5, h6') ?? link.parentElement;
    const credited = document.createElement('span');
    credited.className = 'video-credit';

    if (credit.status === 'restricted' && playsOnItsSite(ref)) {
      // not playable on other sites (private, embedding refused): it is not played here anyway, its site may still
      // show it (a private video of Dailymotion, to whoever has its link)
      continue;
    }
    if (credit.status === 'gone' || credit.status === 'restricted') {
      // a player opened before the answer is closed with it
      if (button?.getAttribute('aria-expanded') === 'true') {
        button.click();
      }
      button?.remove();
      removeThumbnail(link);
      credited.textContent = ` (${credit.status === 'gone' ? labels.gone : labels.restricted})`;
      link.after(credited);
      continue;
    }
    if (credit.status !== 'ok') {
      continue;
    }

    const title = credit.title?.trim();
    const text = link.textContent ?? '';
    // what the author wrote in the link, which may name the author or the site: not an address, not our title
    const written = isAddress(text, link.href) ? '' : normalized(text);
    if (title && isAddress(text, link.href)) {
      link.textContent = title;
    } else if (title && normalized(text) !== normalized(title) && !link.title) {
      // own words or a generic word ("Lien", "vidéo"): kept, the title on hover
      link.title = title;
    }

    if (credit.duration && button) {
      button.dataset.play = `▶ ${formatDuration(credit.duration)}${button.dataset.away ?? ''}`;
      if (button.getAttribute('aria-expanded') !== 'true') {
        button.textContent = button.dataset.play;
      }
    }
    const shape = hasShapedThumbnail(ref) ? validShape(credit.aspect_ratio) : undefined;
    if (shape) {
      const key = videoKey(ref);
      shapes.set(key, shape);
      givenShapes.add(key);
      for (const box of [thumbnails.get(link), players.get(link)]) {
        if (box) {
          setShape(box, shape);
        }
      }
    }

    const duration = thumbnails.get(link)?.querySelector<HTMLElement>('.video-thumbnail-duration');
    if (credit.duration && duration) {
      duration.textContent = formatDuration(credit.duration);
      duration.hidden = false;
    }

    const around = block ? textAround(link, block) : '';
    const site = SITE_NAMES[ref.provider];
    const parts = [];
    const author = credit.author_name?.trim();
    const authorLinked =
      !!credit.author_url &&
      !!block &&
      [...block.querySelectorAll('a')].some((other) => other !== link && other.href === credit.author_url);
    if (author && !authorLinked && !around.includes(normalized(author)) && !written.includes(normalized(author))) {
      parts.push(author);
    }
    if (!around.includes(normalized(site)) && !written.includes(normalized(site))) {
      parts.push(site);
    }
    if (parts.length) {
      credited.textContent = ` ${parts.join(' · ')}`;
      (button ?? link).after(credited);
    }
  }
}
