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

/**
 * Adds a play button after each link of a video of a container: a click opens the player under the paragraph of the
 * link, a second one closes it.
 */
export function addPlayButtons(container: Element, labels: PlayLabels): void {
  for (const link of container.querySelectorAll<HTMLAnchorElement>('a[c2c\\:role=video]')) {
    const ref = readVideoLink(link);
    if (!ref || link.nextElementSibling?.classList.contains('video-play')) {
      continue;
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'video-play no-print';
    button.setAttribute('aria-expanded', 'false');
    const showPlay = () => (button.textContent = `▶ ${labels.play}`);
    showPlay();

    let opened: HTMLDivElement | null = null;
    button.addEventListener('click', () => {
      if (opened) {
        opened.remove();
        opened = null;
        showPlay();
        button.setAttribute('aria-expanded', 'false');
        return;
      }
      opened = player(ref, labels.player(link.textContent?.trim() ?? ''));
      blockOf(link, container).after(opened);
      button.textContent = `■ ${labels.close}`;
      button.setAttribute('aria-expanded', 'true');
    });
    link.after(' ', button);
  }
}
