import retryOn429 from './retry-on-429';

import { HttpClient } from '@/js/apis/http';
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

type LinkedDocument = { document_id: number; title?: string | null };

/** The waypoints, routes and outings that a stop or a line of the transport map leads to */
export type LinkedDocuments = {
  waypoints: (LinkedDocument & { distance: number })[];
  // all the waypoints, nearest first: the lists of routes and outings filter on them
  waypoint_ids: number[];
  routes: LinkedDocument[];
  outings: (LinkedDocument & { date_end: string })[];
};

export type StopSchedules = {
  stop_area: { id: string; name?: string | null; lon: number; lat: number };
  date: string;
  lines: {
    line_id: string | null;
    route_id: string | null;
    code: string | null;
    name: string | null;
    color: string | null;
    text_color: string | null;
    network: string | null;
    mode: string | null;
    direction: string | null;
    departures: string[];
    on_demand: string[];
  }[];
  // false: Navitia has no timetable for that day yet, which is not a day without service
  published: boolean;
  // the next day with a departure, when there is none on `date`: null unless `search_next` was asked for
  next_date: string | null;
  associations: LinkedDocuments;
};

export type LineSchedules = {
  line: {
    line_id: string;
    code: string | null;
    name: string | null;
    network: string | null;
    mode: string | null;
  };
  date: string;
  directions: {
    direction: string | null;
    stops: { id: string | null; name: string | null; stop_area_id: string | null }[];
    // the time at each stop, null where the trip does not call
    trips: { times: (string | null)[]; on_demand: boolean }[];
  }[];
  published: boolean;
  next_date: string | null;
  associations: LinkedDocuments;
};

type ScheduleQuery = {
  navitia_id: string;
  date: string;
  lang?: string;
  // when nothing runs that day, look for the next day of service (one more paid call to Navitia)
  search_next?: true;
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
  http: HttpClient;

  constructor() {
    this.http = new HttpClient({
      baseURL: config.urls.api,
    });
    retryOn429(this.http);
  }

  /** Retrieves public transport stops for a given waypoint */
  getStopareas(waypointId: DocumentId) {
    return limit(() => this.http.get<{ stopareas?: Stoparea[] }>(`/waypoints/${waypointId}/stopareas`));
  }

  /** The planned departures of a stop of the transport map on a day, and the documents it leads to */
  getStopSchedules(params: ScheduleQuery) {
    return this.http.get<StopSchedules>('/transport/stops/schedules', { params }).then((response) => response.data);
  }

  /** The planned timetable of a line of the transport map on a day, and the documents its stops lead to */
  getLineSchedules(params: ScheduleQuery) {
    return this.http.get<LineSchedules>('/transport/lines/schedules', { params }).then((response) => response.data);
  }

  /** Get list of waypoint ids that are accessible in TC for a route */
  getWaypointsAccessibleTC(routeId: DocumentId) {
    return this.http.get(`/routes/${routeId}/stopareaswaypoints`).then((response) => response.data);
  }

  /** Check if a waypoint is accessible by public transport */
  isReachable(waypointId: DocumentId): Promise<boolean> {
    return limit(() => this.http.get<boolean>(`/waypoints/${waypointId}/isReachable`)).then(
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
