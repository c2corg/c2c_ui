import { HttpClient } from '@/js/apis/http';

class YetiService {
  http: HttpClient;

  constructor() {
    this.http = new HttpClient({ baseURL: 'https://api.ensg.eu/' });
  }

  zonesBra() {
    return this.http.get('/zonesbra');
  }

  // T: the summary of the bulletins, as the caller reads it
  bra<T = unknown>() {
    return this.http.get<T>('/bra');
  }
}

export default new YetiService();
