/**
 * TODO: remove this file, its spec and its use in link-preview.ts once GET /<type>s/:id/:lang/preview is in every API
 * (v6_api, branch feature/document-preview-endpoint).
 *
 * The preview of a document from the whole document, for an API without the preview endpoint: heavier, and the most
 * recent image instead of the best one (the images of a document come without their quality).
 */
import type DocumentService from '@/js/apis/c2c/DocumentService';
import type { DocumentPreview } from '@/js/link-preview';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

const SUMMARY_MAX_LENGTH = 300;

/** The start of a text, without what is not a sentence: images, headings, tables, notice marks */
function shorten(text: unknown): string | null {
  if (typeof text !== 'string') {
    return null;
  }
  const plain = text
    .replace(/\[img=[^\]]*\/\]|\[img=[^\]]*\](?:[^[]*\[\/img\])?/g, '')
    .replace(/^\s*(?:#.*|[LR]#.*|\|.*)$/gm, '')
    .replace(/^\s*!{2,4}\s*/gm, '')
    // the links before the cut: one cut in the middle would show its address
    .replace(/\[\[[^|\]]+\|([^\]]+)\]\]/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .trim();
  return plain.length > SUMMARY_MAX_LENGTH ? `${plain.slice(0, SUMMARY_MAX_LENGTH).trimEnd()}…` : plain || null;
}

/** A whole document, as its preview */
export function toPreview(document: C2cDocument): DocumentPreview {
  const images = (document.associations?.images ?? []).filter((image) => image.filename);
  const date = (image: C2cDocument) => (image.date_time ? Date.parse(image.date_time) : 0);
  const [image] = images.sort((a, b) => date(b) - date(a));
  return {
    ...document,
    // in the listings only
    hut_category: document.waypoint_type === 'hut' ? document.custodianship : null,
    locales: document.locales?.map((locale) => ({
      ...locale,
      summary: shorten(locale.summary) ?? shorten(locale.description),
    })),
    image: image
      ? {
          document_id: image.document_id!,
          filename: image.filename as string,
          width: image.width,
          height: image.height,
        }
      : null,
  };
}

export async function fetchPreviewFallback(
  service: DocumentService,
  id: number,
  lang: string
): Promise<DocumentPreview | null> {
  let { data } = await service.get(id, lang);
  if ('redirects_to' in data && data.redirects_to) {
    ({ data } = await service.get(data.redirects_to as number, lang));
  }
  return 'document_id' in data ? toPreview(data as C2cDocument) : null;
}
