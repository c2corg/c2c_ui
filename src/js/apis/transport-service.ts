import axios, { type AxiosInstance } from 'axios';

import retryOn429 from './retry-on-429';

import concurrencyLimit from '@/js/concurrency-limit';
import config from '@/js/config';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

// A document with many access waypoints, or the printing view showing up to 100 documents,
// would otherwise send one request per waypoint at once.
const limit = concurrencyLimit(4);

type DocumentId = string | number;

export type Stoparea = { distance?: number; [key: string]: unknown };

export type DocumentsStopareas = {
  stopareas: (Stoparea & { document_id: DocumentId; distance: number })[];
  // a document without any stop
  missingTransportForWaypoint: boolean;
  // per document id: whether it has stops
  documentResults: Record<string, boolean>;
};

/**
 * The access waypoints whose stops tell whether public transport goes to a document: an access waypoint itself, else
 * the access waypoints associated with it (a route, an outing, another waypoint)
 */
export function accessWaypointIds(document: C2cDocument): DocumentId[] {
  const waypoints =
    document.type === 'w' && document.waypoint_type === 'access'
      ? [document]
      : (document.associations?.waypoints ?? []).filter((waypoint) => waypoint?.waypoint_type === 'access');
  return waypoints.map((waypoint) => waypoint.document_id).filter((id): id is number => Boolean(id));
}

class TransportService {
  axios: AxiosInstance;

  constructor() {
    this.axios = axios.create({
      baseURL: config.urls.api,
    });
    retryOn429(this.axios);
  }

  /** Retrieves public transport stops for a given waypoint */
  getStopareas(waypointId: DocumentId) {
    return limit(() => this.axios.get<{ stopareas?: Stoparea[] }>(`/waypoints/${waypointId}/stopareas`));
  }

  /** Get list of waypoint ids that are accessible in TC for a route */
  getWaypointsAccessibleTC(routeId: DocumentId) {
    return this.axios.get(`/routes/${routeId}/stopareaswaypoints`).then((response) => response.data);
  }

  /** Check if a waypoint is accessible by public transport */
  isReachable(waypointId: DocumentId): Promise<boolean> {
    return limit(() => this.axios.get<boolean>(`/waypoints/${waypointId}/isReachable`)).then(
      (response) => response.data
    );
  }

  /**
   * Whether one of the waypoints is accessible by public transport: asked one after the other, up to the first. To be
   * replaced by a flag served with the document: https://github.com/c2corg/v6_api/issues/2853
   */
  async isAnyReachable(waypointIds: DocumentId[]): Promise<boolean> {
    for (const id of waypointIds) {
      try {
        if (await this.isReachable(id)) return true;
      } catch (error) {
        console.error(`Cannot check whether waypoint ${id} is accessible by public transport`, error);
      }
    }
    return false;
  }

  /** Retrieves stops for multiple waypoints and determines if all are reachable */
  getStopareasForDocuments(documents?: ({ document_id?: DocumentId } | null)[]): Promise<DocumentsStopareas> {
    if (!documents || documents.length === 0) {
      return Promise.resolve({ stopareas: [], missingTransportForWaypoint: false, documentResults: {} });
    }

    const documentResults: Record<string, boolean> = {};
    const allStopareas: DocumentsStopareas['stopareas'] = [];

    const fetchPromises = documents.map((doc) => {
      if (!doc || !doc.document_id) {
        console.warn('Invalid document or missing ID :', doc);
        return Promise.resolve();
      }
      const documentId = doc.document_id;

      return this.getStopareas(documentId)
        .then((response) => {
          const data = response.data;
          const hasStopareas = !!data.stopareas && data.stopareas.length > 0;

          // Store whether this document has stops
          documentResults[documentId] = hasStopareas;

          if (hasStopareas) {
            // Add document_id to each stoparea for reference
            const stopareasForDocument = (data.stopareas ?? []).map((stoparea) => ({
              ...stoparea,
              document_id: documentId, // Associate stoparea with document
              distance: stoparea.distance ?? 0,
            }));
            allStopareas.push(...stopareasForDocument);
          }
        })
        .catch((error: unknown) => {
          console.error(`Error retrieving stops for document ${documentId}:`, error);
          documentResults[documentId] = false;
        });
    });

    return Promise.all(fetchPromises).then(() => {
      const missingTransportForWaypoint = Object.values(documentResults).some((hasTransport) => !hasTransport);
      return {
        stopareas: allStopareas,
        missingTransportForWaypoint,
        documentResults, // Indicates which documents have stops
      };
    });
  }
}

export default new TransportService();
