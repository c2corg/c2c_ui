import DOMPurify, { type Config } from 'dompurify';

import { linkOfEmbed } from '@/js/video-links';

/**
 * Central place to sanitize any HTML coming from a source we don't fully control (wiki articles converted from
 * user-authored markdown, Discourse forum posts, third-party geodata services...) before it is ever assigned to
 * `innerHTML` or bound with `v-html`.
 *
 * Two configurations are exposed:
 *
 * - `sanitizeHtml`: safe default for plain "cooked" HTML (forum posts, external service descriptions). Uses DOMPurify's
 *   built-in allow-list (no script, no inline event handlers, no javascript: URIs, etc).
 * - `sanitizeRichHtml`: same protection, but additionally allows the markup produced by the c2c wiki markdown parser,
 *   which:
 *
 *   - Decorates elements with custom `c2c:*` attributes (consumed by src/components/generics/Markdown.vue to enhance
 *       images, emojis, internal links and figures), which are not part of DOMPurify's default attribute allow-list and
 *       would otherwise be stripped;
 *   - Cooked the videos of the texts as players (YouTube/Vimeo/Dailymotion `<iframe>` elements) before v6_api #2978.
 *
 * No `<iframe>` comes out of `sanitizeRichHtml`: an old player is turned into the link of its video (video-links.ts
 * linkOfEmbed), any other iframe removed, in the tree DOMPurify built, which loads nothing. The page then shows a play
 * button, and adds the player on a click only: nothing is asked of the site of the video before.
 */

const RICH_CONTENT_ATTR_ALLOWLIST = [
  // custom c2c: attributes produced by the wiki markdown -> html conversion
  'c2c:role',
  'c2c:document-id',
  'c2c:document-type',
  'c2c:url',
  'c2c:url-proxy',
  'c2c:size',
  // the size of the original of an embedded image (v6_api #2579)
  'c2c:width',
  'c2c:height',
  'c2c:position',
  'c2c:emoji-db',
  'c2c:svg-name',
  'c2c:lang',
  'c2c:slug',
  'c2c:anchor',
  // the links of the videos (v6_api #2978)
  'c2c:provider',
  'c2c:video-id',
  'c2c:start',
  'c2c:form',
  // the layout blocks (v6_api #3058, layout-blocks.ts)
  'c2c:label',
  'c2c:module',
  'c2c:options',
];

const RICH_CONTENT_CONFIG: Config = {
  // only to read the address of an old player (see linkOfEmbed)
  ADD_TAGS: ['iframe'],
  ADD_ATTR: RICH_CONTENT_ATTR_ALLOWLIST,
};

export function sanitizeHtml<T extends string | null | undefined>(html: T): T {
  if (!html) {
    return html;
  }

  return DOMPurify.sanitize(html, { USE_PROFILES: { html: true } }) as T;
}

export function sanitizeRichHtml<T extends string | null | undefined>(html: T): T {
  if (!html) {
    return html;
  }

  // a tree of a document of its own, not in the page: its iframes load nothing
  const body = DOMPurify.sanitize(html, { ...RICH_CONTENT_CONFIG, RETURN_DOM: true });
  if (!body) {
    return '' as T;
  }
  linkOfEmbed(body);
  return body.innerHTML as T;
}

export default DOMPurify;
