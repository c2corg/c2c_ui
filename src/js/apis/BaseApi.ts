import { reactive } from 'vue';
import type * as z from 'zod/mini';

import { checkResponse } from './check-response';
import { HttpClient, type HttpResponse, type RequestOptions } from './http';
import retryOn429 from './retry-on-429';

/// ////////////////////////////////////////////////////////////////////////////////
// Technically, we should do this in any API call to enhance promise with response :
// let result = this.http.get(url).then(response => result.response = response)
//
// but, Promise prototype is not writable
// So let's polyfill it, whith a Promise-like object

// T: the type of the response data. any until the API responses are typed (#4747)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export class ApiData<T = any> {
  response: HttpResponse<T> | null = null;
  error: unknown = null;
  data: T | null = null;
  loading = true;
  // set through the reactive proxy in the constructor
  private promise_!: Promise<HttpResponse<T>>;

  constructor(promise: Promise<HttpResponse<T>>) {
    // reactive itself: components show its loading, data and error. Vue 3 tracks changes made through the reactive
    // proxy only, not through the object it wraps: the request callbacks below must set them on the proxy
    const self = reactive(this) as this;

    self.promise_ = promise;

    promise.then(
      (response) => {
        self.loading = false;
        self.response = response;
        self.data = response.data;
      },
      (error: unknown) => {
        self.loading = false;
        self.error = error;
      }
    );

    return self;
  }

  then(successCallback?: (response: HttpResponse<T>) => unknown, errorCallback?: (error: unknown) => unknown): this {
    // then() returns this, not the derived promise: nobody can catch that one. Without an error callback, a failed
    // request would reject it unhandled; the error stays available in this.error and through catch().
    // Errors thrown by the callbacks are still reported.
    this.promise_.then(successCallback, errorCallback ?? (() => {}));
    return this;
  }

  catch(callback: (error: unknown) => unknown): this {
    this.promise_.catch(callback);
    return this;
  }
}

export default class BaseApi {
  http: HttpClient;

  constructor(apiUrl: string) {
    this.http = new HttpClient({ baseURL: apiUrl });
    retryOn429(this.http);
  }

  /*
   * Generic request helpers
   */

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  get<T = any>(url: string, params?: RequestOptions): ApiData<T> {
    return new ApiData(this.http.get<T>(url, params));
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  post<T = any>(url: string, body?: unknown): ApiData<T> {
    return new ApiData(this.http.post<T>(url, body));
  }

  // the same requests, whose response is checked against its schema (check-response.ts), and typed by it: the data
  // is the API's, so it has the schema's input type
  getValidated<S extends z.ZodMiniType>(url: string, schema: S, params?: RequestOptions): ApiData<z.input<S>> {
    return new ApiData(this.validated(this.http.get(url, params), schema, `GET ${url}`));
  }

  postValidated<S extends z.ZodMiniType>(url: string, schema: S, body?: unknown): ApiData<z.input<S>> {
    return new ApiData(this.validated(this.http.post(url, body), schema, `POST ${url}`));
  }

  patchValidated<S extends z.ZodMiniType>(
    url: string,
    schema: S,
    body?: unknown,
    options?: RequestOptions
  ): ApiData<z.input<S>> {
    return new ApiData(this.validated(this.http.patch(url, body, options), schema, `PATCH ${url}`));
  }

  private validated<S extends z.ZodMiniType>(
    request: Promise<HttpResponse>,
    schema: S,
    description: string
  ): Promise<HttpResponse<z.input<S>>> {
    return request.then((response) => {
      checkResponse(schema, response.data, description);
      return response as HttpResponse<z.input<S>>;
    });
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  put<T = any>(url: string, body?: unknown): ApiData<T> {
    return new ApiData(this.http.put<T>(url, body));
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  delete<T = any>(url: string, body?: RequestOptions): ApiData<T> {
    return new ApiData(this.http.delete<T>(url, body));
  }
}
