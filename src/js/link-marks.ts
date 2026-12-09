/**
 * The marks of the links to other sites on a document page, for the moderators (v6_api GET
 * /documents/external-links/{id}): after each link that needs a look, a small tag (red: not the page any more, orange:
 * doubtful, blue: moved to an address to use), with what the checker saw, leading to the external links tab searched on
 * that address.
 *
 * A link of a site the checker cannot read, never checked by hand or more than a year ago, gets a grey tag leading to
 * the links to check by hand.
 *
 * The cooked texts are cached and the same for everyone: the marks are added in the browser, by the document view
 * (provideLinkMarks) to the texts (Markdown.vue, markLinks) and the address fields (DocumentField.vue).
 */
import { inject, provide, ref, watch, type InjectionKey, type Ref } from 'vue';
import type { RouteLocationRaw } from 'vue-router';

import c2c from '@/js/apis/c2c';
import type { DocumentLinkMark } from '@/js/apis/c2c/schemas';

export type LinkMarks = Map<string, DocumentLinkMark>;

type Gettext = (text: string) => string;

// provided by the document view, injected by its texts and fields (exported for the tests)
export const LINK_MARKS_KEY: InjectionKey<Ref<LinkMarks>> = Symbol('link-marks');

// the documents whose links are checked: the collaborative ones (the API leaves out personal articles and images)
const UNCHECKED_TYPES = ['o', 'u', 'x'];

// the class of the tag of each mark (Bulma colours)
const MARK_CLASSES: Record<DocumentLinkMark['mark'], string> = {
  broken: 'is-danger',
  doubtful: 'is-warning',
  // grey: nothing wrong seen, nobody looked
  hand: '',
  moved: 'is-info',
};

/** The external links tab, searched on the address of a link: the links to check by hand for one of those */
export function linkMarkRoute(link: Pick<DocumentLinkMark, 'url' | 'mark'>): RouteLocationRaw {
  const query: Record<string, string> = { kind: 'external', q: link.url };
  if (link.mark === 'hand') {
    query.view = 'hand';
  }
  return { name: 'moderation', params: { tab: 'broken-links' }, query };
}

export function linkMarkClass(link: DocumentLinkMark): string {
  return MARK_CLASSES[link.mark];
}

/** The text of the tag */
export function linkMarkLabel(link: DocumentLinkMark, $gettext: Gettext): string {
  switch (link.mark) {
    case 'broken':
      return $gettext('Broken link');
    case 'doubtful':
      return $gettext('Doubtful link');
    case 'hand':
      return $gettext('To check by hand');
    default:
      return $gettext('Link moved');
  }
}

/** The tooltip of the tag: what the checker saw */
export function linkMarkTitle(link: DocumentLinkMark, $gettext: Gettext): string {
  const parts: string[] = [];
  if (link.review === 'gone') {
    parts.push($gettext('A moderator said it is not the right page any more.'));
  } else if (link.review === 'taken_over') {
    parts.push($gettext('A moderator said the domain was taken over.'));
  } else if (link.mark === 'hand') {
    parts.push(
      $gettext('The link checker cannot read this site: the link was never checked by hand, or more than a year ago.')
    );
  } else {
    parts.push(statusText(link, $gettext));
  }
  if (link.http_status || link.error) {
    parts.push([link.http_status, link.error].filter(Boolean).join(' '));
  }
  if (link.final_url) {
    parts.push($gettext('Leads to:') + ' ' + link.final_url);
  }
  parts.push($gettext('Click to see it in the external links tab.'));
  return parts.join('\n');
}

function statusText(link: DocumentLinkMark, $gettext: Gettext): string {
  switch (link.status) {
    case 'dead':
      return $gettext('The page does not answer any more.');
    case 'failing':
      return $gettext('The page failed at the last checks.');
    case 'parked':
      return $gettext('The domain is parked or for sale.');
    case 'suspect':
      return $gettext('The page changed: it may not be the right one any more.');
    case 'offsite':
      return $gettext('The link leads to another site.');
    default:
      return $gettext('The link is redirected to a new address, to use instead.');
  }
}

/**
 * The marks of the document of a view, for the texts and fields of its page: loaded for a moderator, on the normal view
 * of a collaborative document
 */
export function provideLinkMarks(target: () => { documentId: number; type: string } | null): Ref<LinkMarks> {
  const marks = ref<LinkMarks>(new Map());
  provide(LINK_MARKS_KEY, marks);
  let asked = 0;
  watch(
    () => {
      const value = target();
      return value && !UNCHECKED_TYPES.includes(value.type) ? value.documentId : null;
    },
    (documentId) => {
      const current = ++asked;
      marks.value = new Map();
      if (documentId === null) {
        return;
      }
      c2c.moderator.getDocumentExternalLinks(documentId).then(
        (response) => {
          if (current === asked) {
            marks.value = new Map(response.data.links.map((link) => [link.url, link]));
          }
        },
        // no marks: the page is the same
        () => undefined
      );
    },
    { immediate: true }
  );
  return marks;
}

/** The marks of the page, if any (none outside a document view) */
export function injectLinkMarks(): Ref<LinkMarks> | null {
  return inject(LINK_MARKS_KEY, null);
}

/**
 * Adds a tag after each marked link of a rendered text (the marks added before removed): a link to the external links
 * tab, opened by `open`
 */
export function markLinks(
  container: HTMLElement,
  marks: LinkMarks,
  $gettext: Gettext,
  open: (link: DocumentLinkMark, event: MouseEvent) => void,
  href: (link: DocumentLinkMark) => string
) {
  for (const old of container.querySelectorAll('a.link-mark')) {
    old.remove();
  }
  if (!marks.size) {
    return;
  }
  for (const anchor of container.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    // the address as the API stores it: the href of the cooked HTML, unescaped
    const link = marks.get(anchor.getAttribute('href') ?? '');
    if (!link) {
      continue;
    }
    const tag = document.createElement('a');
    tag.className = `link-mark tag is-light ${linkMarkClass(link)}`;
    tag.href = href(link);
    tag.textContent = linkMarkLabel(link, $gettext);
    tag.title = linkMarkTitle(link, $gettext);
    tag.addEventListener('click', (event) => open(link, event));
    anchor.after(tag);
  }
}
