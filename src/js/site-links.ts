// The address of a page of a document of the site (https://www.camptocamp.org/routes/123/fr/slug#anchor), to write
// it [[routes/123#anchor|label]] instead: such a link opens in the site, in the language of the reader, and follows
// the renamed documents. The same rule as the API (c2corg_api/markdown/site_links.py): only the pages of documents,
// the query dropped (the short links have none), a lowercase anchor.

const SITE_DOCUMENT_RE =
  /^https?:\/\/(?:www\.|m\.)?camptocamp\.org\/([a-z]+)\/(\d+)(?:\/[a-z]{2}(?:\/[a-z0-9-]+)?)?\/?(?:\?[^\s#()]*)?(?:#([a-z0-9_-]+))?$/i;

// document ids are postgres integers
const MAX_DOCUMENT_ID = 2 ** 31 - 1;

export type SiteDocumentAddress = { documentId: number; anchor: string | null };

/** The document of an address of the site, or null (not a page of a document, an uppercase anchor) */
export function parseSiteDocumentAddress(text: string): SiteDocumentAddress | null {
  const match = SITE_DOCUMENT_RE.exec(text.trim());
  if (!match) {
    return null;
  }
  const documentId = Number(match[2]);
  const anchor = match[3] ?? null;
  // the anchor of a [[...]] is lowercase
  if (documentId > MAX_DOCUMENT_ID || (anchor !== null && anchor !== anchor.toLowerCase())) {
    return null;
  }
  return { documentId, anchor };
}

/** [[link#anchor|label]]: the label without what would end it (a bracket, a line break) */
export function wikilink(link: string, anchor: string | null, label: string): string {
  const shown = label.replace(/[[\]]/g, '').replace(/\s+/g, ' ').trim() || link;
  return `[[${link}${anchor ? '#' + anchor : ''}|${shown}]]`;
}
