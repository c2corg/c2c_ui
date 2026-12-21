// What the link dialog of the editor (LinkHelper.vue) writes: a link to a document of the site ([[type/id|label]]), a
// link to an address of the site, written the same way, or a link to another site ([label](url)).

import { wikilink, type SiteDocumentAddress } from '@/js/site-links';

/** An address of the site written as a web link, to make internal once the API gives its document (MarkdownEditor) */
export type PendingDocumentLink = { address: SiteDocumentAddress; label: string | null };

export type LinkInput = {
  tab: 'document' | 'address';
  // the document chosen (document tab), its path (`routes`) and its title
  target: { type?: string; document_id?: number } | null;
  targetPath: string | null;
  targetTitle: string;
  // the address typed (address tab), the document of the site it is the address of, and its link and title
  url: string;
  address: SiteDocumentAddress | null;
  resolved: { link: string; title: string } | null;
  // the text to display, empty for the default one (the title of the document, or the address)
  label: string;
};

// the text of a [label](url) without what would end it
const markdownLabel = (label: string) => label.replace(/[[\]]/g, '').replace(/\s+/g, ' ').trim();

/** The text to write, and the address to make internal later; null when there is nothing to write yet */
export function linkMarkup(input: LinkInput): { written: string; pending: PendingDocumentLink | null } | null {
  const label = input.label.trim();
  if (input.tab === 'document') {
    if (!input.target?.document_id || !input.targetPath) {
      return null;
    }
    return {
      written: wikilink(`${input.targetPath}/${input.target.document_id}`, null, label || input.targetTitle),
      pending: null,
    };
  }
  const url = input.url.trim();
  if (!url) {
    return null;
  }
  if (input.address && input.resolved) {
    return {
      written: wikilink(input.resolved.link, input.address.anchor, label || input.resolved.title),
      pending: null,
    };
  }
  const written = `[${markdownLabel(label) || url}](${url})`;
  return { written, pending: input.address ? { address: input.address, label: label || null } : null };
}

// a selection longer than this is not a name to search
const MAX_SEARCHED = 80;

/** How the dialog opens on the selected text: an address in the address tab, other words searched and displayed */
export function parseInsertedLink(selected: string): {
  tab: 'document' | 'address';
  url: string;
  search: string;
  label: string;
} {
  const text = selected.trim();
  if (/^https?:\/\/\S+$/i.test(text)) {
    return { tab: 'address', url: text, search: '', label: '' };
  }
  const searchable = text.length <= MAX_SEARCHED && !text.includes('\n');
  return { tab: 'document', url: '', search: searchable ? text : '', label: text };
}
