/**
 * The previews of the documents (v6_api GET /<type>s/:id/:lang/preview): the popup of a link hovered (link-preview.ts)
 * and the cards of the texts that lead to a document (MarkdownDocumentCard.vue). Each asked once for a while.
 */
import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import { isHttpError } from '@/js/apis/http';
import type { Image } from '@/js/image-urls';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

// how long a preview is kept, in case the document changes
const CACHE_AGE = 5 * 60 * 1000;

export type DocumentPreview = C2cDocument & { image?: Image | null };

/** The document a link leads to */
export type PreviewTarget = { documentType: string; id: number; lang: string };

const cache = new Map<string, { time: number; preview: Promise<DocumentPreview | null> }>();

async function fetchPreview(documentType: string, id: number, lang: string): Promise<DocumentPreview | null> {
  const service = c2c[documentType as 'route'] as DocumentService;
  let { data } = await service.getPreview(id, lang);
  if ('redirects_to' in data && data.redirects_to) {
    // a merged document: the one it was merged into
    ({ data } = await service.getPreview(data.redirects_to, lang));
  }
  return 'document_id' in data ? (data as DocumentPreview) : null;
}

/** The preview of a document, null when it cannot be had */
export function loadPreview({ documentType, id, lang }: PreviewTarget): Promise<DocumentPreview | null> {
  const key = `${documentType}/${id}/${lang}`;
  const cached = cache.get(key);
  if (cached && Date.now() - cached.time < CACHE_AGE) {
    return cached.preview;
  }
  const preview = fetchPreview(documentType, id, lang).catch((error: unknown) => {
    // no such document: not asked again. Another error (network...) may not last
    if (!isHttpError(error) || error.response?.status !== 404) {
      cache.delete(key);
    }
    return null;
  });
  cache.set(key, { time: Date.now(), preview });
  return preview;
}
