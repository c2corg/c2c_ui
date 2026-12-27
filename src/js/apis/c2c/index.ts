import AssociationService from './AssociationService';
import DocumentService from './DocumentService';
import FavouritesService from './FavouritesService';
import FeedService from './FeedService';
import ForumService from './ForumService';
import ModeratorService from './ModeratorService';
import UserProfileService from './UserProfileService';
import {
  accessSuggestions,
  densityHeatmap,
  densityTracks,
  documentChanges,
  documentsPage,
  mapPeaks,
  rotatedImage,
  routeCrowding,
  searchResults,
  weatherObservations,
  weatherStations,
  documentLink,
  linkSuggestionsMatched,
  videoCredits,
} from './schemas';
import { type SessionRefusal, sentWithFormerToken, sessionRefusal } from './session-refusal';
import type { Params } from './types';

export type AccessSuggestionsRequest = {
  // longitude, latitude
  position: [number, number] | null;
  waypoints: number[];
  // undefined for a route being created
  route?: number;
};

/** What the editor sends to find the names to link in the language it edits (see matchLinkSuggestions) */
export type LinkSuggestionsMatchRequest = {
  // undefined for a document being created
  document_id?: number;
  // its letter: r, w, c, b, a
  document_type: string;
  article_type?: string | null;
  lang: string;
  fields: Record<string, string | null>;
  // the documents associated in the editor, saved or not
  associations?: number[];
  // its point in the editor (EPSG:3857)
  point?: [number, number];
};

import BaseApi from '@/js/apis/BaseApi';
import { type HttpRequestConfig, type HttpResponse, isHttpError } from '@/js/apis/http';
import config from '@/js/config';
import constants from '@/js/constants';

// the answer of the image backend to an upload: the stored file, its size, and a JPEG preview when asked
export type UploadedImage = { filename: string; width?: number; height?: number; size?: number; preview?: string };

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
    // with the current token. Added first: the other error handlers see the answer of the second request
    this.http.onError((error) => {
      const config: (HttpRequestConfig & { retriedWithCurrentToken?: boolean }) | undefined = isHttpError(error)
        ? error.config
        : undefined;
      const current = this.http.defaults.headers.Authorization;
      if (config && current && !config.retriedWithCurrentToken && sentWithFormerToken(error, current)) {
        config.retriedWithCurrentToken = true;
        config.headers = { ...config.headers, Authorization: current };
        return this.http.request(config);
      }
      return Promise.reject(error);
    });

    // TODO
    // once https://github.com/c2corg/v6_api/issues/730 is fixed
    // add an error handler on 401 responses (not authorized), and if
    // user is logged, log-out it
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
    this.http.onError((error) => {
      const reason = sessionRefusal(error, this.http.defaults.headers.Authorization);
      if (reason) {
        callback(reason);
      }
      return Promise.reject(error);
    });
  }

  setAuthorizationToken(token: string | null) {
    if (token) {
      this.http.defaults.headers.Authorization = 'JWT token="' + token + '"';
    } else {
      delete this.http.defaults.headers.Authorization;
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

  // by month, the outings of a route and how crowded they say it was (the box "When to go")
  getRouteCrowding(id: number) {
    return this.getValidated(`/routes/${id}/crowding`, routeCrowding);
  }

  // the credit of videos (title, author, duration), `provider:id` each: read from the database of the API, nothing is
  // asked of the sites of the videos
  getVideos(ids: string[], signal?: AbortSignal) {
    return this.getValidated('/videos', videoCredits, { params: { ids: ids.join(',') }, signal });
  }

  // the thumbnail of a video, `provider:id`, passed on by the API: the browser asks nothing of the site of the video
  videoThumbnailUrl(id: string): string {
    return `${config.urls.api}/videos/thumbnail?id=${encodeURIComponent(id)}`;
  }

  // the weather stations with their latest values, and the observations of one over the last days
  getWeatherStations(signal?: AbortSignal) {
    return this.getValidated('/weather-stations', weatherStations, { signal });
  }

  getWeatherObservations(id: string, days = 7, signal?: AbortSignal) {
    return this.getValidated(`/weather-stations/${encodeURI(id)}/observations`, weatherObservations, {
      params: { days },
      signal,
    });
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
    onUploadProgress: HttpRequestConfig['onUploadProgress'],
    onSuccess: (response: HttpResponse<UploadedImage>) => unknown,
    onFailure: (error: unknown) => unknown,
    // a small JPEG of the stored image in the response, for the files the browser cannot show (HEIC, TIFF)
    { preview = false }: { preview?: boolean } = {}
  ) {
    const formData = new FormData();

    formData.append('file', file);

    /* can't user post_ helper: it's not the API url */
    /* TODO : move this function in another service... */
    // the browser gives the Content-Type of the FormData, with its boundary
    return this.http
      .post<UploadedImage>(config.urls.imageBackend + '/upload' + (preview ? '?preview=1' : ''), formData, {
        onUploadProgress,
      })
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

  // the links to add in a text being edited (docs/link-suggestions.md of v6_api, step 3): nothing is stored
  matchLinkSuggestions(body: LinkSuggestionsMatchRequest) {
    return this.postValidated('/documents/link-suggestions/match', linkSuggestionsMatched, body);
  }

  // the accesses a document being edited may start from, saved or not: from its position (the start of its track) and its
  // linked waypoints, one of them at least, and from the tracks of the outings of a saved route
  getAccessSuggestions(params: AccessSuggestionsRequest) {
    const { position, waypoints, route } = params;
    return this.getValidated('/documents/access-suggestions', accessSuggestions, {
      params: {
        lon: position?.[0],
        lat: position?.[1],
        waypoints: waypoints.length ? waypoints.join(',') : undefined,
        route,
      },
    });
  }

  cooker(data: object) {
    return this.post('/cooker', data);
  }
}

// export a singleton
const c2c = new CamptocampApi();

export default c2c;
