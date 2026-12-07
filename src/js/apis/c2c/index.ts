import type { AxiosRequestConfig, AxiosResponse, InternalAxiosRequestConfig } from 'axios';

import AssociationService from './AssociationService';
import DocumentService from './DocumentService';
import FavouritesService from './FavouritesService';
import FeedService from './FeedService';
import ForumService from './ForumService';
import ModeratorService from './ModeratorService';
import UserProfileService from './UserProfileService';
import {
  densityHeatmap,
  densityTracks,
  documentChanges,
  documentsPage,
  mapPeaks,
  rotatedImage,
  searchResults,
  documentLink,
} from './schemas';
import { type SessionRefusal, sentWithFormerToken, sessionRefusal } from './session-refusal';
import type { Params } from './types';

import BaseApi from '@/js/apis/BaseApi';
import config from '@/js/config';
import constants from '@/js/constants';

export class CamptocampApi extends BaseApi {
  userProfile: UserProfileService;
  moderator: ModeratorService;
  association: AssociationService;
  feed: FeedService;
  forum: ForumService;
  favourites: FavouritesService;
  // one DocumentService per document type (c2c.route, c2c.waypoint...), from constants.documentTypes
  [documentType: string]: unknown;

  constructor() {
    super(config.urls.api);

    this.userProfile = new UserProfileService(this);
    this.moderator = new ModeratorService(this);
    this.association = new AssociationService(this);
    this.feed = new FeedService(this);
    this.forum = new ForumService(this);
    this.favourites = new FavouritesService(this);

    for (const type of constants.documentTypes) {
      this[type] = new DocumentService(this, type);
    }

    // a request refused because its token was replaced meanwhile (renewed while it was on its way) is sent once more,
    // with the current token. Added first: the other interceptors see the answer of the second request
    this.axios.interceptors.response.use(undefined, (error: unknown) => {
      const config = (error as { config?: InternalAxiosRequestConfig & { retriedWithCurrentToken?: boolean } })?.config;
      const current = this.axios.defaults.headers.common.Authorization;
      if (config && !config.retriedWithCurrentToken && sentWithFormerToken(error, current)) {
        config.retriedWithCurrentToken = true;
        config.headers.Authorization = current as string;
        return this.axios.request(config);
      }
      return Promise.reject(error);
    });

    // TODO
    // once https://github.com/c2corg/v6_api/issues/730 is fixed
    // add an intercpetor on 401 responses (not authorized), and if
    // user is logged, log-out it
    // this.axios.interceptors.response.use(
    //     response => response,
    //     function(error){
    //         return Promise.reject(error)
    //     }
    // )
  }

  getApiLang(lang: string): string;
  getApiLang(lang?: string): string | undefined;
  getApiLang(lang?: string): string | undefined {
    // some UI langs may not yet be present in API
    // some UI langs may also be more precise than API lang (zh for instance)

    if (lang === 'zh_CN') {
      return 'zh';
    } else {
      return lang;
    }
  }

  // calls back when the API refuses the session of a request: its token is no longer valid, or the account blocked
  onSessionRefused(callback: (reason: SessionRefusal) => void) {
    this.axios.interceptors.response.use(undefined, (error: unknown) => {
      const reason = sessionRefusal(error, this.axios.defaults.headers.common.Authorization);
      if (reason) {
        callback(reason);
      }
      return Promise.reject(error);
    });
  }

  setAuthorizationToken(token: string | null) {
    if (token) {
      this.axios.defaults.headers.common.Authorization = 'JWT token="' + token + '"';
    } else if (this.axios.defaults.headers.common.Authorization) {
      delete this.axios.defaults.headers.common.Authorization;
    }
  }

  /* some function that not belong to a dedicated service */

  search(params?: Params) {
    return this.getValidated('/search', searchResults, { params });
  }

  // the routes a GPS track most likely followed, best first; track: an encoded polyline (see encodeTrack)
  suggestRoutes(track: string, params?: Params) {
    return this.getValidated('/routes/suggest', documentsPage, { params: { ...params, track } });
  }

  getRecentChanges(params?: Params) {
    return this.getValidated('/documents/changes', documentChanges, { params });
  }

  /* the map overlays: the density and the tracks of the outings and routes in a box (EPSG:3857). The request can be
   * cancelled with `signal` */

  getOutingsHeatmap(params?: Params, signal?: AbortSignal) {
    return this.getValidated('/outings/map/heatmap', densityHeatmap, { params, signal });
  }

  getOutingsTracks(params?: Params, signal?: AbortSignal) {
    return this.getValidated('/outings/map/tracks', densityTracks, { params, signal });
  }

  getRoutesHeatmap(params?: Params, signal?: AbortSignal) {
    return this.getValidated('/routes/map/heatmap', densityHeatmap, { params, signal });
  }

  getRoutesTracks(params?: Params, signal?: AbortSignal) {
    return this.getValidated('/routes/map/tracks', densityTracks, { params, signal });
  }

  // the summits and passes of a box (EPSG:3857), short, for the names of the panorama
  getMapPeaks(params?: Params) {
    return this.getValidated('/waypoints/map/peaks', mapPeaks, { params });
  }

  /* image service, I'm lazy. TODO :
   * uploadImage() must be a dedicated API in @/js/uploadFileApi.js
   * createImages() may not deserve a dedicated service, and can stay here
   */

  /*
   * Upload images service
   */
  uploadImage(
    file: Blob,
    onUploadProgress: AxiosRequestConfig['onUploadProgress'],
    onSuccess: (response: AxiosResponse) => unknown,
    onFailure: (error: unknown) => unknown,
    // a small JPEG of the stored image in the response, for the files the browser cannot show (HEIC, TIFF)
    { preview = false }: { preview?: boolean } = {}
  ) {
    const formData = new FormData();

    formData.append('file', file);

    const requestConfig: AxiosRequestConfig = {
      headers: {
        'Content-Type': undefined, // overwrite with undefined
      },
      onUploadProgress,
    };

    /* can't user post_ helper: it's not the API url */
    /* TODO : move this function in another service... */
    return this.axios
      .post(config.urls.imageBackend + '/upload' + (preview ? '?preview=1' : ''), formData, requestConfig)
      .then(onSuccess)
      .catch(onFailure);
  }

  createImages(images: object[]) {
    return this.post('/images/list', { images });
  }

  // a quarter turn clockwise (90), anticlockwise (-90), or a half turn: the image gets a new file, a new version
  rotateImage(documentId: number, rotation: 90 | -90 | 180) {
    return this.postValidated('/images/rotate', rotatedImage, { document_id: documentId, rotation });
  }

  // the link of a document by its id, as a [[type/id|label]] writes it: its real type, the target of a merge, its
  // title (404: no such document)
  getDocumentLink(documentId: number, lang?: string) {
    return this.getValidated(`/documents/link/${documentId}`, documentLink, { params: { lang } });
  }

  cooker(data: object) {
    return this.post('/cooker', data);
  }
}

// export a singleton
const c2c = new CamptocampApi();

export default c2c;
