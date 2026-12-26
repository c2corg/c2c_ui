import {
  accountRemoval,
  accountRemovalsCount,
  accountRemovalsPage,
  deletedDocumentDetails,
  deletedDocumentsPage,
  documentExternalLinks,
  dismissedDuplicates,
  duplicateImagesPage,
  externalHostReview,
  externalLinkArchive,
  externalLinkRecheck,
  externalLinkReplace,
  externalLinkReview,
  externalLinksPage,
  imagesOfDeletion,
  brokenEmbedsPage,
  brokenLinksPage,
  documentLinkSuggestions,
  linkSuggestionDismissed,
  linkSuggestionName,
  linkSuggestionRules,
  linkSuggestionStats,
  linkSuggestionsApplied,
  linkSuggestionsPage,
  linkSuggestionUndone,
  missingAccessesPage,
  siteAddressesPage,
  siteAddressesRewrite,
  orphanImagesPage,
  restoreResult,
  unmergeResult,
  type AccountRemoval,
  type AccountRemovalReason,
  type AccountRemovalSide,
  type ExternalLinkFilter,
  type ExternalLinkReview,
  type LinkArchiveAction,
  type LinkSuggestionAction,
  type LinkSuggestionApplyItem,
  type LinkSuggestionDismissReason,
  type LinkSuggestionLevel,
  type LinkSuggestionNameAction,
} from './schemas';
import type { Api, DocumentId } from './types';

export default class ModeratorService {
  constructor(private api: Api) {}

  /*
   * Protection service
   */
  protectDocument(documentId: DocumentId) {
    return this.api.post('/documents/protect', { document_id: documentId });
  }

  unprotectDocument(documentId: DocumentId) {
    return this.api.post('/documents/unprotect', { document_id: documentId });
  }

  /*
   * Delete service
   */

  deleteDocument(documentId: DocumentId) {
    return this.api.delete('/documents/delete/' + documentId);
  }

  // what the deletion does to the images linked to the document, asked before deleting it
  getImagesOfDeletion(documentId: DocumentId) {
    return this.api.getValidated('/documents/delete/' + documentId + '/images', imagesOfDeletion);
  }

  deleteLocale(documentId: DocumentId, lang: string) {
    const url = '/documents/delete/' + String(documentId) + '/' + lang;
    return this.api.delete(url, {});
  }

  /*
   * Deleted documents and merges, kept 29 days by the API to be restored or undone
   */
  getDeletedDocuments(offset = 0, limit = 30, filters: DeletedDocumentsFilters = {}) {
    return this.api.getValidated('/documents/deleted', deletedDocumentsPage, {
      params: { offset, limit, ...filters },
    });
  }

  getDeletedDocument(id: number) {
    return this.api.getValidated('/documents/deleted/' + id, deletedDocumentDetails);
  }

  restoreDeletedDocument(id: number) {
    // $gettext('This document was already restored', 'API message')
    // $gettext('This document was deleted too long ago', 'API message')
    // $gettext('The document exists', 'API message')
    // $gettext('The document was deleted: restore it first', 'API message')
    // $gettext('The locale was written again since its deletion', 'API message')
    return this.api.postValidated('/documents/deleted/' + id + '/restore', restoreResult, {});
  }

  unmergeDocument(id: number) {
    // $gettext('This merge was already undone', 'API message')
    // $gettext('This merge was done too long ago', 'API message')
    // $gettext('Unknown format of the merge', 'API message')
    // $gettext('The target was deleted: restore it first', 'API message')
    // $gettext('The source was deleted: restore it first', 'API message')
    // $gettext('The target was merged since into another document: undo that first', 'API message')
    // $gettext('The source no longer redirects to the target', 'API message')
    return this.api.postValidated('/documents/merged/' + id + '/unmerge', unmergeResult, {});
  }

  /*
   * Images linked to no document
   */
  getOrphanImages(offset = 0, limit = 30, imageType?: string) {
    return this.api.getValidated('/images/orphans', orphanImagesPage, {
      params: { offset, limit, image_type: imageType || undefined },
    });
  }

  /*
   * The routes (or the huts, or the climbing sites) with no access linked, the most used first; dismissed: those told
   * to need none
   */
  getMissingAccesses(offset = 0, limit = 30, { kind, activity, area, dismissed }: MissingAccessFilters = {}) {
    return this.api.getValidated('/documents/missing-access', missingAccessesPage, {
      params: {
        offset,
        limit,
        kind: kind || undefined,
        activity: activity || undefined,
        area: area ?? undefined,
        dismissed: dismissed || undefined,
      },
    });
  }

  dismissMissingAccess(documentId: DocumentId, reason?: string) {
    return this.api.post('/documents/missing-access/dismiss', {
      document_id: documentId,
      reason: reason || undefined,
    });
  }

  restoreMissingAccess(documentId: DocumentId) {
    return this.api.post('/documents/missing-access/restore', { document_id: documentId });
  }

  /*
   * The images shown in the texts of documents ([img=ID]) that do not show: deleted, missing or not an image
   */
  getBrokenEmbeds(offset = 0, limit = 30) {
    return this.api.getValidated('/images/broken-embeds', brokenEmbedsPage, { params: { offset, limit } });
  }

  /*
   * The links in the texts of collaborative documents whose page does not show the document: deleted, missing, of
   * another type, or of an unknown type
   */
  getBrokenLinks(offset = 0, limit = 30) {
    return this.api.getValidated('/documents/broken-links', brokenLinksPage, { params: { offset, limit } });
  }

  /*
   * The names of waypoints and routes written in texts without a link, the documents linked twice and the links whose
   * words name another document: by text (document locale), the most suggestions first
   */
  getLinkSuggestions(
    offset = 0,
    limit = 30,
    {
      level,
      rule,
      action,
      docType,
      lang,
      area,
    }: {
      level?: LinkSuggestionLevel;
      rule?: string;
      action?: LinkSuggestionAction;
      docType?: string;
      lang?: string;
      area?: number;
    } = {}
  ) {
    return this.api.getValidated('/documents/link-suggestions', linkSuggestionsPage, {
      params: {
        offset,
        limit,
        level: level || undefined,
        rule: rule || undefined,
        action: action || undefined,
        doc_type: docType || undefined,
        lang: lang || undefined,
        area: area ?? undefined,
      },
    });
  }

  // the rules of the suggestions, with their open suggestions by level
  getLinkSuggestionRules() {
    return this.api.getValidated('/documents/link-suggestions/stats', linkSuggestionRules);
  }

  // the measures of the rules (decisions of the last `days`), the names most dismissed, the last runs
  getLinkSuggestionStats() {
    return this.api.getValidated('/documents/link-suggestions/stats', linkSuggestionStats);
  }

  // how a name is suggested: set aside (its open suggestions removed at once), to check, allowed; null: as decided
  setLinkSuggestionName(key: string, action: LinkSuggestionNameAction | null) {
    return this.api.postValidated('/documents/link-suggestions/name', linkSuggestionName, { key, action });
  }

  // the texts of a document, with their suggestions
  getDocumentLinkSuggestions(documentId: DocumentId) {
    return this.api.getValidated(`/documents/link-suggestions/${documentId}`, documentLinkSuggestions);
  }

  // a new version of the locale with the links; 409 if the text changed since `version`
  applyLinkSuggestions(documentId: DocumentId, lang: string, version: number, items: LinkSuggestionApplyItem[]) {
    return this.api.postValidated('/documents/link-suggestions/apply', linkSuggestionsApplied, {
      document_id: documentId,
      lang,
      version,
      items,
    });
  }

  dismissLinkSuggestion(id: number, reason?: LinkSuggestionDismissReason) {
    return this.api.postValidated('/documents/link-suggestions/dismiss', linkSuggestionDismissed, { id, reason });
  }
  /** Undo a decision of the moderator: a dismissal, or a link applied (`version`: the version of the text seen) */
  undoLinkSuggestion(decision: number, version?: number) {
    return this.api.postValidated('/documents/link-suggestions/undo', linkSuggestionUndone, { decision, version });
  }

  /*
   * The collaborative documents writing links to documents of the site as full addresses, with the [[type/id|label]]
   * each would become
   */
  getSiteAddresses(offset = 0, limit = 30) {
    return this.api.getValidated('/documents/site-addresses', siteAddressesPage, { params: { offset, limit } });
  }

  // a new version by the moderator; the texts that cannot be rewritten safely are left as they are (unsafe)
  rewriteSiteAddresses(documentId: DocumentId) {
    return this.api.postValidated('/documents/site-addresses/rewrite', siteAddressesRewrite, {
      document_id: documentId,
    });
  }

  /*
   * The links to other sites of collaborative documents, as checked: by default the ones that need a look (gone,
   * dead, failing, parked, suspect, offsite); `reviewed`: those reviewed genuine or of a trusted host instead;
   * `hand`: those of the sites the checker cannot read, to check by hand; `newLinks`: those added lately by
   * contributors and not reviewed, the last added first; `archived`: those whose texts link their archived copy,
   * the last decided first
   */
  getExternalLinks(
    offset = 0,
    limit = 30,
    {
      statuses,
      host,
      reviewed,
      q,
      hand,
      newLinks,
      archived,
      videos,
    }: {
      statuses?: ExternalLinkFilter[];
      host?: string;
      reviewed?: boolean;
      q?: string;
      hand?: boolean;
      newLinks?: boolean;
      archived?: boolean;
      videos?: boolean;
    } = {}
  ) {
    return this.api.getValidated('/documents/external-links', externalLinksPage, {
      params: {
        offset,
        limit,
        status: statuses?.length ? statuses.join(',') : undefined,
        host: host || undefined,
        reviewed: reviewed || undefined,
        // in the address (host included)
        q: q || undefined,
        // the links of the sites the checker cannot read, to check by hand (whatever their status)
        hand: hand || undefined,
        // the links added in the last 30 days by contributors, not reviewed (whatever their status)
        new: newLinks || undefined,
        // the links whose texts link their archived copy (Wayback Machine)
        archived: archived || undefined,
        // the links of the video sites, the removed or not playable videos first (whatever their status)
        video: videos || undefined,
      },
    });
  }

  // the links of a document page that need a look (its marks): none for a document not collaborative
  getDocumentExternalLinks(documentId: DocumentId) {
    return this.api.getValidated(`/documents/external-links/${documentId}`, documentExternalLinks);
  }

  // null: no review any more
  reviewExternalLink(url: string, review: ExternalLinkReview | null) {
    return this.api.postValidated('/documents/external-links/review', externalLinkReview, { url, review });
  }

  // a trusted host: its links are genuine, even those its robots.txt keeps from being checked
  reviewExternalHost(host: string, review: 'trusted' | null) {
    return this.api.postValidated('/documents/external-links/review-host', externalHostReview, { host, review });
  }

  // checked again at the next run of the checker (every 10 minutes)
  recheckExternalLink(url: string) {
    return this.api.postValidated('/documents/external-links/recheck', externalLinkRecheck, { url });
  }

  // the link checked again first: replaced only if still redirected to newUrl, a page that answers, permanently
  // unless temporary (a temporary redirection accepted by the moderator)
  replaceExternalLink(url: string, newUrl: string, temporary = false) {
    return this.api.postValidated('/documents/external-links/replace', externalLinkReplace, {
      url,
      new_url: newUrl,
      temporary,
    });
  }

  // use: the texts link the copy (archiveUrl: another copy of the page than the one proposed), each document changed
  // gets a new version; refuse: no copy is usable; cancel: no decision any more, the texts link the address again
  archiveExternalLink(url: string, action: LinkArchiveAction, archiveUrl?: string) {
    return this.api.postValidated('/documents/external-links/archive', externalLinkArchive, {
      url,
      action,
      archive_url: archiveUrl || undefined,
    });
  }

  /*
   * Images uploaded more than once: merged with POST /documents/merge, deleted, or dismissed
   */
  getDuplicateImages(offset = 0, limit = 30, sameDocument = false) {
    return this.api.getValidated('/images/duplicates', duplicateImagesPage, {
      params: { offset, limit, same_document: sameDocument || undefined },
    });
  }

  // without `against`: all the images of `imageIds` are not copies of each other. With `against`: each image of
  // `imageIds` is not a copy of those of `against`
  dismissDuplicateImages(imageIds: DocumentId[], against?: DocumentId[]) {
    return this.api.postValidated('/images/duplicates/dismiss', dismissedDuplicates, {
      image_ids: imageIds,
      ...(against ? { against } : {}),
    });
  }

  /*
   * Removal requests of user accounts: anonymization, merge with another account of the user, spam
   */
  // open: in progress or validated, the ones still to process
  getAccountRemovals(status: 'open' | 'done' | 'cancelled', offset = 0, limit = 30) {
    return this.api.getValidated('/users/removals', accountRemovalsPage, { params: { status, offset, limit } });
  }

  countAccountRemovals() {
    return this.api.getValidated('/users/removals/count', accountRemovalsCount);
  }

  requestAccountRemoval(request: AccountRemovalRequest) {
    return this.api.postValidated('/users/removals', accountRemoval, request);
  }

  // the forum discussion, while the request is in progress
  updateAccountRemoval(id: number, forumUrl: string) {
    return this.api.put<AccountRemoval>('/users/removals/' + id, { forum_url: forumUrl });
  }

  validateAccountRemoval(id: number, side: AccountRemovalSide) {
    return this.api.postValidated(`/users/removals/${id}/validate`, accountRemoval, { side });
  }

  // a new forum discussion may be given, the same one is kept otherwise
  unvalidateAccountRemoval(id: number, side: AccountRemovalSide, forumUrl?: string) {
    return this.api.postValidated(`/users/removals/${id}/unvalidate`, accountRemoval, {
      side,
      ...(forumUrl ? { forum_url: forumUrl } : {}),
    });
  }

  cancelAccountRemoval(id: number, forumUrl?: string) {
    return this.api.postValidated(
      `/users/removals/${id}/cancel`,
      accountRemoval,
      forumUrl ? { forum_url: forumUrl } : {}
    );
  }

  /*
   * Merge service
   */
  mergeDocuments(sourceDocumentId: DocumentId, targetDocumentId: DocumentId) {
    const data = {
      source_document_id: sourceDocumentId,
      target_document_id: targetDocumentId,
    };

    return this.api.post('/documents/merge', data);
  }

  revertDocument(documentId: DocumentId, lang: string, versionId: DocumentId) {
    return this.api.post('/documents/revert', {
      document_id: documentId,
      lang,
      version_id: versionId,
    });
  }

  /** Block account service */
  isAccountBlocked(userId: DocumentId) {
    return this.api.get('/users/blocked/' + userId);
  }

  blockAccount(userId: DocumentId) {
    return this.api.post('/users/block', { user_id: userId });
  }

  unblockAccount(userId: DocumentId) {
    return this.api.post('/users/unblock', { user_id: userId });
  }

  /** Mask/unmask version service */
  maskVersion(documentId: DocumentId, lang: string, versionId: DocumentId) {
    return this.api.post('/versions/mask', {
      document_id: documentId,
      lang: lang,
      version_id: versionId,
    });
  }

  unmaskVersion(documentId: DocumentId, lang: string, versionId: DocumentId) {
    return this.api.post('/versions/unmask', {
      document_id: documentId,
      lang: lang,
      version_id: versionId,
    });
  }
}

export type MissingAccessKind = 'routes' | 'huts' | 'climbing_sites';

export interface MissingAccessFilters {
  kind?: MissingAccessKind;
  activity?: string;
  area?: number;
  dismissed?: boolean;
}

/** The filters of the deleted documents: a type letter, user ids, days (YYYY-MM-DD, included) */
export interface DeletedDocumentsFilters {
  type?: string;
  author?: number;
  deleted_by?: number;
  deleted_since?: string;
  deleted_until?: string;
  // only the deletions, or only the merges
  kind?: 'deleted' | 'merged';
}

// POST /users/removals: the API finds the forum accounts; an anonymization and a spam go to the closed account
export type AccountRemovalRequest = {
  user_id: number;
  reason: AccountRemovalReason;
  // when the user asked for it: required for an anonymization, which waits 7 days after it
  user_request_date?: string;
  executable_after: string;
  // the other account of the user, for a merge
  target_user_id?: number;
  forum_url?: string;
};
