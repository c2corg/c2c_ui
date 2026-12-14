/*
 * A light rendering of a short markdown text, for previews (the conditions of the recent outings of a route,
 * c2corg/c2c_ui#5425), without the request to the API cooker: emphasis, line breaks and list items are rendered;
 * links are replaced by their text, titles and embedded images are dropped. Not a full markdown parser: the documents
 * themselves are cooked by the API (cooker.ts).
 */
import { sanitizeHtml } from './sanitize-html';

const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function renderInlineMarkdown(markdown: string | null | undefined): string {
  if (!markdown?.trim()) {
    return '';
  }

  const html = escapeHtml(markdown.trim())
    .replace(/\[img=[^\]]*\/\]/g, '') // embedded images
    .replace(/\[img=[^\]]*\][^]*?\[\/img\]/g, '')
    .replace(/\[\[[^|\]]+\|([^\]]+)\]\]/g, '$1') // internal links: their text
    .replace(/\[([^\]]+)\]\([^)\s]+\)/g, '$1') // external links: their text
    .replace(/^[ \t]*#{1,6}[ \t]*/gm, '') // titles
    .replace(/^[ \t]*[-*+][ \t]+/gm, '• ') // list items
    .replace(/\*\*(?=\S)([^\n]+?)\*\*/g, '<strong>$1</strong>')
    .replace(/__(?=\S)([^\n]+?)__/g, '<strong>$1</strong>')
    .replace(/\*(?=\S)([^*\n]+?)\*/g, '<em>$1</em>')
    .replace(/(^|[^\w])_(?=\S)([^_\n]+?)_(?!\w)/g, '$1<em>$2</em>')
    .replace(/[ \t]*\n\s*/g, '<br>'); // line breaks, and paragraphs as a line break: a preview is short

  return sanitizeHtml(html.trim());
}
