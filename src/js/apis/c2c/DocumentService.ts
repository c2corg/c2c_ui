import * as z from 'zod/mini';

import { document, documentPreview, documentsPage, fullDocuments, redirection } from './schemas';
import type { Api, DocumentId, Params } from './types';

export default class DocumentService {
  constructor(
    private api: Api,
    private documentType: string
  ) {}

  // `signal` cancels the request (a page showing the latest answer only)
  getAll(params?: Params, signal?: AbortSignal) {
    return this.api.getValidated('/' + this.documentType + 's', documentsPage, { params, signal });
  }

  fullDownload(params: Params, limit?: number, onProgress?: (loaded: number, total: number) => void) {
    // will load the ENTIRE list of document. Limited to 2000 docs

    const MAX_SIZE = 2000;
    const API_MAX_LIMIT = 100;

    let cancelled = false;

    limit = limit || MAX_SIZE;
    limit = limit > MAX_SIZE ? MAX_SIZE : limit;

    class CancelablePromise<T> extends Promise<T> {
      cancel() {
        cancelled = true;
      }
    }

    return new CancelablePromise<unknown[]>((resolve, reject) => {
      const result: unknown[] = [];

      const download = (offset = 0) => {
        if (cancelled) {
          return;
        }

        this.getAll({ ...params, offset, limit: API_MAX_LIMIT })
          .then(({ data }) => {
            if (cancelled) {
              return;
            }

            for (const document of data.documents) {
              result.push(document);
            }

            onProgress?.(result.length, data.total);

            if (data.documents.length === 0 || result.length === data.total || result.length >= limit) {
              resolve(result);
            } else {
              download(offset + 100);
            }
          })
          .catch((error) => {
            if (cancelled) {
              return;
            }

            reject(error);
          });
      };

      download();
    });
  }

  /** What the popup of a link to the document shows, or the document it was merged into */
  getPreview(id: DocumentId, lang: string) {
    return this.api.getValidated(`/${this.documentType}s/${id}/${this.api.getApiLang(lang)}/preview`, documentPreview);
  }

  // the full schema of the type (the common fields for a type without one), or a merged document
  private get documentSchema() {
    return z.union([fullDocuments[this.documentType] ?? document, redirection]) as unknown as typeof document;
  }

  // never the page of the document (getCooked): the editor, the map sheets... not counted in its views (view=0)
  get(id: DocumentId, lang?: string, signal?: AbortSignal) {
    return this.api.getValidated('/' + this.documentType + 's/' + id, this.documentSchema, {
      params: { l: this.api.getApiLang(lang), view: 0 },
      signal,
    });
  }

  // `view`: the reader opens the document (its page, an image in the viewer), counted in its views; the other reads
  // (favourites, offline copies, prints, statistics...) send view=0 (v6_api view_count.py)
  getCooked(id: DocumentId, prefered_lang: string, { view = false } = {}) {
    prefered_lang = this.api.getApiLang(prefered_lang);
    const promise = this.api.getValidated(
      '/' + this.documentType + 's/' + id + `?cook=${prefered_lang}` + (view ? '' : '&view=0'),
      this.documentSchema
    );

    return promise;
  }

  getVersion(id: DocumentId, lang: string, versionId: DocumentId) {
    const url = '/' + this.documentType + 's/' + id + '/' + this.api.getApiLang(lang) + '/' + versionId;
    return this.api.get(url);
  }

  save(document: { document_id: DocumentId }, comment: string) {
    return this.api.put('/' + this.documentType + 's/' + document.document_id, {
      document,
      message: comment,
    });
  }

  create(document: object) {
    return this.api.post('/' + this.documentType + 's', document);
  }

  getHistory(document_id: DocumentId, lang: string) {
    return this.api.get('/document/' + document_id + '/history/' + this.api.getApiLang(lang));
  }
}
