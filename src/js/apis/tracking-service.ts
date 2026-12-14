import { HttpClient, type HttpParams } from '@/js/apis/http';
import config from '@/js/config';

export type Vendor = 'strava' | 'suunto' | 'garmin' | 'polar' | 'coros' | 'decathlon';

export type Status = 'not-configured' | 'configured' | 'token-lost';

export type Activity = {
  id: number;
  userId: number;
  vendor: Vendor;
  vendorId: string;
  date: string;
  name?: string;
  deviceName?: string;
  // the activity type, translated per language
  type: Record<string, string | undefined>;
  length?: number;
  heightDiffUp?: number;
  duration?: number;
  miniature?: string;
  // the c2c activity matching the vendor's activity type, if any: to prefill the outing
  c2cActivities?: string[];
  // the vendors that have this outing, the one of `id` first (tracking groups the copies of an outing)
  sources?: ActivitySource[];
};

export type ActivitySource = { id: number; vendor: Vendor; vendorId: string; deviceName?: string };

export type Geometry = { type: 'LineString'; coordinates: number[][] };

class TrackingService {
  baseURL: string | undefined;
  http: HttpClient;

  constructor() {
    this.baseURL = config.urls.tracking;
    this.http = new HttpClient({ baseURL: this.baseURL });
  }

  get url() {
    return this.baseURL;
  }

  setAuthorizationToken(token?: string | null) {
    if (token) {
      this.http.defaults.headers.Authorization = `Bearer ${token}`;
    } else {
      delete this.http.defaults.headers.Authorization;
    }
  }

  exchangeToken(vendor: Vendor, userId: number, params: HttpParams) {
    return this.http.get(`/${vendor}/exchange-token/${userId}`, { params });
  }

  requestGarminAuthorizationUrl(userId: number) {
    return this.http.get<{ url: string }>(`/garmin/request-token/${userId}`);
  }

  getStatus(userId: number) {
    return this.http.get<Partial<Record<Vendor, Status>>>(`/users/${userId}/status`);
  }

  getActivities(userId: number, lang?: string) {
    return this.http.get<Activity[]>(`/users/${userId}/activities${lang ? '?lang=' + lang : ''}`);
  }

  getActivityGeometry(userId: number, activityId: number) {
    return this.http.get<Geometry | undefined>(`/users/${userId}/activities/${activityId}/geometry`);
  }

  deauthorize(vendor: Vendor, userId: number) {
    return this.http.post<void>(`/${vendor}/deauthorize/${userId}`);
  }
}

export default new TrackingService();
