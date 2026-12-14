/**
 * The links of the texts to a copy the Wayback Machine kept of a page gone (web.archive.org/web/<date>/<address>),
 * written by contributors or by the moderators replacing a dead link by its copy (v6_api POST
 * /documents/external-links/archive): a small "archive 2016" tag after each, its title saying the date of the copy and
 * the page it is a copy of, so that readers know they will see an old page.
 */

// https://web.archive.org/web/20160423083526/http://www.example.com/page (the 14 digits: when the copy was taken;
// some write fewer, or a suffix such as id_ or if_)
const COPY_RE = /^https?:\/\/web\.archive\.org\/web\/(\d{4})(\d{2})?(\d{2})?\d*(?:[a-z]{2}_)?\/(.+)$/;

export type ArchiveCopy = {
  // the year, and the day (YYYY-MM-DD) when known
  year: string;
  date: string | null;
  // the address of the page copied
  original: string;
};

/** The copy an address leads to, or null: not a copy of the Wayback Machine */
export function archiveCopy(href: string): ArchiveCopy | null {
  const match = COPY_RE.exec(href);
  if (!match) {
    return null;
  }
  const [, year, month, day, original] = match;
  return { year: year!, date: month && day ? `${year}-${month}-${day}` : null, original: original! };
}

type Texts = {
  // the title of the tag: the date and the page of the copy
  title: (copy: ArchiveCopy) => string;
  // the text of the tag: "archive 2016"
  label: (copy: ArchiveCopy) => string;
};

/** After each link of the container to a copy of the Wayback Machine, a tag saying it is one */
export function markArchiveLinks(container: HTMLElement, texts: Texts): void {
  for (const anchor of container.querySelectorAll<HTMLAnchorElement>('a[href*="web.archive.org/web/"]')) {
    const copy = archiveCopy(anchor.getAttribute('href') ?? '');
    if (!copy || anchor.nextElementSibling?.classList.contains('archive-tag')) {
      continue;
    }
    const title = texts.title(copy);
    anchor.title = title;
    const tag = document.createElement('span');
    tag.className = 'archive-tag';
    tag.title = title;
    tag.textContent = texts.label(copy);
    anchor.after(tag);
  }
}
