import dayjs from 'dayjs';
import timezone from 'dayjs/plugin/timezone';
import utc from 'dayjs/plugin/utc';

import { sanitizeHtml } from '@/js/sanitize-html';

dayjs.extend(utc);
dayjs.extend(timezone);

/**
 * The HTML of a forum post ("cooked" by Discourse), made ready to be shown outside the forum.
 *
 * Discourse completes its HTML with its own scripts and styles, which the pages of this site do not have. Here:
 *
 * - The HTML is sanitized first (sanitize-html.ts): everything below only reads or adds trusted values.
 * - Relative URLs (`/u/<user>`, `/groups/...`, `/c/...`, `/t/...`, `/uploads/...`) are made absolute on the forum: they
 *   would otherwise point to this site.
 * - Links to other sites open in a new tab, as on the forum: the reader stays on the page.
 * - The overlay of the uploaded images (file name, size, icons), shown on hover by the forum, is removed: it would show
 *   as text glued under the image.
 * - The empty anchor links of the headings are removed: their name becomes the id of the heading.
 * - The dates of the local-dates plugin, a UTC string in the HTML, are shown in the reader's time zone and language.
 * - The uploaded videos, an empty placeholder filled by the forum's scripts, become a video player.
 * - The spoilers can be focused, to reveal them with the keyboard (the styles blur them).
 *
 * The styles of this HTML are those of the comments, in CommentsBox.vue (`.discourse-content`).
 */
export type ForumCookedOptions = {
  // the URL of the forum, without trailing slash
  forumUrl: string;
  // the language of the dates, a BCP 47 tag (Intl): the page's (<html lang>) when missing
  locale?: string;
  // the time zone of the dates: the browser's when missing
  timeZone?: string;
};

const URL_ATTRIBUTES = ['href', 'src', 'poster'];

const isRootRelative = (url: string) => url.startsWith('/') && !url.startsWith('//');

function absolute(url: string, forumUrl: string): string {
  return isRootRelative(url) ? forumUrl + url : url;
}

// "a.jpg, b.jpg 1.5x, c.jpg 2x"
function absoluteSrcset(srcset: string, forumUrl: string): string {
  return srcset
    .split(',')
    .map((candidate) => {
      const [url, ...descriptors] = candidate.trim().split(/\s+/);
      return [absolute(url, forumUrl), ...descriptors].join(' ');
    })
    .join(', ');
}

// an http(s) URL, absolute on the forum when relative; null for any other scheme
function httpUrl(url: string | null, forumUrl: string): string | null {
  if (!url) {
    return null;
  }
  try {
    const parsed = new URL(absolute(url, forumUrl), forumUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null;
  } catch {
    return null;
  }
}

function makeUrlsAbsolute(root: DocumentFragment, forumUrl: string) {
  for (const attribute of URL_ATTRIBUTES) {
    for (const element of root.querySelectorAll(`[${attribute}]`)) {
      element.setAttribute(attribute, absolute(element.getAttribute(attribute)!, forumUrl));
    }
  }
  for (const element of root.querySelectorAll('[srcset]')) {
    element.setAttribute('srcset', absoluteSrcset(element.getAttribute('srcset')!, forumUrl));
  }
}

function openOtherSitesInNewTab(root: DocumentFragment) {
  for (const link of root.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    let url: URL;
    try {
      url = new URL(link.getAttribute('href')!, window.location.href);
    } catch {
      continue;
    }
    if ((url.protocol === 'https:' || url.protocol === 'http:') && url.origin !== window.location.origin) {
      link.setAttribute('target', '_blank');
      link.setAttribute('rel', 'noopener noreferrer');
    }
  }
}

// the names Discourse gives to the anchors of the headings of a post (p-<post id>-<slug>)
const HEADING_ANCHOR_NAME = /^p-\d+-[\w-]+$/;

function removeDiscourseDecorations(root: DocumentFragment) {
  // file name, size and icons of the uploaded images
  for (const element of root.querySelectorAll('.lightbox-wrapper .meta')) {
    element.remove();
  }
  // the anchors of the headings, empty links: their name goes to the heading, the target of the links of the post to it.
  // Only Discourse's names: an id taken from the post could shadow a global of the page (DOM clobbering)
  for (const anchor of root.querySelectorAll('a.anchor:empty')) {
    const name = anchor.getAttribute('name');
    const heading = anchor.parentElement;
    if (name && HEADING_ANCHOR_NAME.test(name) && heading && /^H[1-6]$/.test(heading.tagName) && !heading.id) {
      heading.id = name;
    }
    anchor.remove();
  }
}

function formatLocalDates(root: DocumentFragment, { locale, timeZone }: ForumCookedOptions) {
  locale ??= document.documentElement.lang || undefined;
  for (const element of root.querySelectorAll<HTMLElement>('.discourse-local-date[data-date]')) {
    const { date, time, timezone: zone } = element.dataset;
    const dateTime = time ? `${date} ${time}` : date!;
    let instant: dayjs.Dayjs;
    try {
      instant = zone ? dayjs.tz(dateTime, zone) : dayjs.utc(dateTime);
    } catch {
      continue; // an unknown time zone
    }
    if (!instant.isValid()) {
      continue;
    }
    try {
      // a date without time is a day, the same in every time zone
      const format = time
        ? new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'short', timeZone })
        : new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' });
      element.textContent = format.format(time ? instant.toDate() : dayjs.utc(date).toDate());
    } catch {
      // an unknown locale or time zone: keep the forum's text
    }
  }
}

function replaceVideoPlaceholders(root: DocumentFragment, forumUrl: string) {
  for (const placeholder of root.querySelectorAll<HTMLElement>('.video-placeholder-container')) {
    const src = httpUrl(placeholder.dataset.videoSrc ?? null, forumUrl);
    if (!src) {
      placeholder.remove();
      continue;
    }
    const video = placeholder.ownerDocument.createElement('video');
    video.setAttribute('src', src);
    video.setAttribute('controls', '');
    video.setAttribute('preload', 'metadata');
    const poster = httpUrl(placeholder.dataset.thumbnailSrc ?? null, forumUrl);
    if (poster) {
      video.setAttribute('poster', poster);
    }
    placeholder.replaceWith(video);
  }
}

function makeSpoilersFocusable(root: DocumentFragment) {
  for (const spoiler of root.querySelectorAll('.spoiler')) {
    spoiler.setAttribute('tabindex', '0');
  }
}

export function cookForumHtml(cooked: string, options: ForumCookedOptions): string {
  const template = document.createElement('template');
  // a template's content is inert: no image loads while it is processed
  template.innerHTML = sanitizeHtml(cooked);
  const root = template.content;

  makeUrlsAbsolute(root, options.forumUrl);
  replaceVideoPlaceholders(root, options.forumUrl);
  openOtherSitesInNewTab(root);
  removeDiscourseDecorations(root);
  formatLocalDates(root, options);
  makeSpoilersFocusable(root);

  return template.innerHTML;
}
