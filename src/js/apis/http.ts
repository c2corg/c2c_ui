/*
 * A small HTTP client over fetch, with what the app used of axios, and its behaviour:
 * - the URL is the baseURL joined with the url (unless absolute), followed by the query params, serialized as axios
 *   did (see serializeParams)
 * - a plain object or array is sent as JSON; FormData, URLSearchParams, Blob and strings as they are, the browser
 *   giving their Content-Type
 * - the body of the answer is parsed as JSON when it is JSON, kept as text otherwise (or with responseType: 'text')
 * - an answer out of 2xx rejects with an HttpError holding the response; no answer (network error, CORS refusal)
 *   rejects with an HttpError without response, and so does a request cancelled by its signal
 * - with onUploadProgress, the request goes through XMLHttpRequest: fetch does not tell the progress of an upload
 */

// the query params of a request: their values are written as text, arrays repeat their key (key[]=a&key[]=b)
export type HttpParams = Record<string, unknown> | URLSearchParams;

// headers without value are not sent (e.g. to let the browser give the Content-Type of a FormData)
export type HttpHeaders = Record<string, string | undefined>;

export type UploadProgress = { loaded: number; total?: number };

export interface HttpRequestConfig {
  url?: string;
  // lower case, as axios had it: get, post...
  method?: string;
  baseURL?: string;
  params?: HttpParams;
  data?: unknown;
  // the headers sent: the instance's ones, with the request's ones over them (set by request())
  headers?: HttpHeaders;
  signal?: AbortSignal;
  // sends the cookies of another origin, and reads its answer when it allows them
  withCredentials?: boolean;
  // the body as text, never parsed as JSON
  responseType?: 'text';
  onUploadProgress?: (progress: UploadProgress) => void;
}

// T: the type of the response data, unknown until the caller checks it
export interface HttpResponse<T = unknown> {
  data: T;
  status: number;
  statusText: string;
  // by lower-case name
  headers: Record<string, string>;
  config: HttpRequestConfig;
}

export class HttpError<T = unknown> extends Error {
  // ERR_BAD_REQUEST (4xx), ERR_BAD_RESPONSE (5xx), ERR_NETWORK or ERR_CANCELED, as axios named them
  code: string;
  config: HttpRequestConfig;
  // the answer of the server, if it answered
  response?: HttpResponse<T>;

  constructor(message: string, code: string, config: HttpRequestConfig, response?: HttpResponse<T>) {
    super(message);
    this.name = 'HttpError';
    this.code = code;
    this.config = config;
    this.response = response;
  }
}

export const isHttpError = (error: unknown): error is HttpError => error instanceof HttpError;

// encodeURIComponent, keeping the characters axios kept: ':', '$', ',', and the spaces as '+'
const encode = (text: string) =>
  encodeURIComponent(text).replace(/%3A/gi, ':').replace(/%24/g, '$').replace(/%2C/gi, ',').replace(/%20/g, '+');

const isObject = (value: unknown): value is object => typeof value === 'object' && value !== null;

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  isObject(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value));

const unbracketed = (key: string) => key.replace(/\[\]$/, '');

/**
 * The query string of params, as axios serialized them: null and undefined are left out, dates in ISO format, a flat
 * array repeats its key with brackets (key[]=a&key[]=b), nested objects and arrays give bracketed keys (a[b]=1,
 * a[0]=1)
 */
export function serializeParams(params: HttpParams): string {
  if (params instanceof URLSearchParams) {
    return params.toString();
  }
  const pairs: string[] = [];
  const add = (key: string, value: unknown) =>
    pairs.push(encode(key) + '=' + encode(value instanceof Date ? value.toISOString() : String(value)));
  const visit = (value: unknown, path: string[]): void => {
    if (value === null || value === undefined) {
      return;
    }
    if (path.length === 1 && Array.isArray(value) && !value.some(isObject)) {
      value.forEach((item) => item !== null && item !== undefined && add(unbracketed(path[0]) + '[]', item));
    } else if (Array.isArray(value) || isPlainObject(value)) {
      Object.entries(value).forEach(([key, item]) => visit(item, [...path, key]));
    } else {
      add(
        path.length > 1 ? path.map((key, i) => (i ? `[${unbracketed(key)}]` : unbracketed(key))).join('') : path[0],
        value
      );
    }
  };
  Object.entries(params).forEach(([key, value]) => visit(value, [key]));
  return pairs.join('&');
}

/** The URL of a request: its url after its baseURL (unless absolute), then its params */
export function buildUrl({ baseURL, url = '', params }: HttpRequestConfig): string {
  let full =
    baseURL && !/^([a-z][a-z\d+\-.]*:)?\/\//i.test(url)
      ? baseURL.replace(/\/?\/$/, '') + '/' + url.replace(/^\/+/, '')
      : url;
  const query = params ? serializeParams(params) : '';
  if (query) {
    // without the fragment, whose '?' is not the query's
    full = full.split('#')[0];
    full += (full.includes('?') ? '&' : '?') + query;
  }
  return full;
}

const sentAsIs = (data: unknown) =>
  typeof data === 'string' ||
  data instanceof FormData ||
  data instanceof URLSearchParams ||
  data instanceof Blob ||
  data instanceof ArrayBuffer ||
  ArrayBuffer.isView(data);

// fetch, as XMLHttpRequest: the only way to know the progress of an upload
function fetchWithProgress(url: string, init: RequestInit, onUploadProgress: (progress: UploadProgress) => void) {
  return new Promise<Response>((resolve, reject) => {
    // cancelled before it is sent, as fetch: nothing is sent
    if (init.signal?.aborted) {
      reject(new DOMException('canceled', 'AbortError'));
      return;
    }
    const xhr = new XMLHttpRequest();
    xhr.open(init.method!, url);
    new Headers(init.headers).forEach((value, name) => xhr.setRequestHeader(name, value));
    xhr.withCredentials = init.credentials === 'include';
    xhr.upload.onprogress = (event) =>
      onUploadProgress({ loaded: event.loaded, total: event.lengthComputable ? event.total : undefined });
    xhr.onload = () => {
      const headers = new Headers();
      for (const line of xhr.getAllResponseHeaders().split('\r\n')) {
        const colon = line.indexOf(':');
        if (colon > 0) headers.append(line.slice(0, colon).trim(), line.slice(colon + 1).trim());
      }
      // no body for 204, 205 and 304
      resolve(new Response(xhr.responseText || null, { status: xhr.status, statusText: xhr.statusText, headers }));
    };
    xhr.onerror = xhr.onabort = () => reject(new TypeError('Network Error'));
    init.signal?.addEventListener('abort', () => xhr.abort());
    xhr.send(init.body as XMLHttpRequestBodyInit | null | undefined);
  });
}

async function send<T>(config: HttpRequestConfig): Promise<HttpResponse<T>> {
  const { method = 'get', data, headers = {}, signal, withCredentials, onUploadProgress } = config;
  const sent = new Headers();
  for (const [name, value] of Object.entries(headers)) {
    if (value !== undefined) sent.set(name, value);
  }
  let body: BodyInit | undefined;
  // as XMLHttpRequest, no body for GET and HEAD (fetch refuses one)
  if (data !== undefined && data !== null && !['get', 'head'].includes(method.toLowerCase())) {
    if (sentAsIs(data)) {
      body = data as BodyInit;
    } else {
      body = JSON.stringify(data);
      if (!sent.has('Content-Type')) sent.set('Content-Type', 'application/json');
      // the request sent again (after a 429, a renewed token) sends the same body, as axios did, and not the
      // object as the caller changed it meanwhile
      config.data = body;
      config.headers = { ...headers, 'Content-Type': sent.get('Content-Type')! };
    }
  }
  const init: RequestInit = {
    method: method.toUpperCase(),
    headers: sent,
    body,
    signal,
    credentials: withCredentials ? 'include' : 'same-origin',
  };

  let answer: Response;
  let text: string;
  try {
    answer = await (onUploadProgress
      ? fetchWithProgress(buildUrl(config), init, onUploadProgress)
      : fetch(buildUrl(config), init));
    text = await answer.text();
  } catch {
    if (signal?.aborted) {
      throw new HttpError('canceled', 'ERR_CANCELED', config);
    }
    throw new HttpError('Network Error', 'ERR_NETWORK', config);
  }

  let parsed: unknown = text;
  if (text && config.responseType !== 'text') {
    try {
      parsed = JSON.parse(text);
    } catch {
      // not JSON: kept as text
    }
  }
  const { status } = answer;
  const response: HttpResponse<T> = {
    data: parsed as T,
    status,
    statusText: answer.statusText,
    headers: Object.fromEntries(answer.headers),
    config,
  };
  if (status < 200 || status >= 300) {
    throw new HttpError(
      'Request failed with status code ' + status,
      status < 500 ? 'ERR_BAD_REQUEST' : 'ERR_BAD_RESPONSE',
      config,
      response
    );
  }
  return response;
}

// the headers of the instance, with the request's ones over them whatever the case of their names: accept: undefined
// does not send the Accept of the instance
function mergeHeaders(defaults: HttpHeaders, overrides: HttpHeaders = {}): HttpHeaders {
  const merged = { ...defaults };
  for (const [name, value] of Object.entries(overrides)) {
    for (const existing of Object.keys(merged)) {
      if (existing.toLowerCase() === name.toLowerCase()) delete merged[existing];
    }
    merged[name] = value;
  }
  return merged;
}

// called with the error of a failed request: rejects with it, or resolves with the response of another request
export type ErrorHandler = (error: unknown) => Promise<HttpResponse>;

export type RequestOptions = Omit<HttpRequestConfig, 'url' | 'method'>;

export class HttpClient {
  defaults: { baseURL?: string; headers: HttpHeaders };
  private errorHandlers: ErrorHandler[] = [];

  constructor({ baseURL, headers = {} }: { baseURL?: string; headers?: HttpHeaders } = {}) {
    this.defaults = { baseURL, headers: { Accept: 'application/json, text/plain, */*', ...headers } };
  }

  /** Handles the errors of the requests, in the order handlers are added: each one gets the outcome of the former */
  onError(handler: ErrorHandler): void {
    this.errorHandlers.push(handler);
  }

  request<T = unknown>(config: HttpRequestConfig): Promise<HttpResponse<T>> {
    let response = send<T>({
      baseURL: this.defaults.baseURL,
      ...config,
      // in the config of an error too: the error handlers read it (retry-on-429)
      method: (config.method ?? 'get').toLowerCase(),
      headers: mergeHeaders(this.defaults.headers, config.headers),
    });
    for (const handler of this.errorHandlers) {
      response = response.catch(handler) as Promise<HttpResponse<T>>;
    }
    return response;
  }

  get<T = unknown>(url: string, options?: RequestOptions): Promise<HttpResponse<T>> {
    return this.request<T>({ ...options, url, method: 'get' });
  }

  delete<T = unknown>(url: string, options?: RequestOptions): Promise<HttpResponse<T>> {
    return this.request<T>({ ...options, url, method: 'delete' });
  }

  post<T = unknown>(url: string, data?: unknown, options?: RequestOptions): Promise<HttpResponse<T>> {
    return this.request<T>({ ...options, url, method: 'post', data });
  }

  put<T = unknown>(url: string, data?: unknown, options?: RequestOptions): Promise<HttpResponse<T>> {
    return this.request<T>({ ...options, url, method: 'put', data });
  }

  patch<T = unknown>(url: string, data?: unknown, options?: RequestOptions): Promise<HttpResponse<T>> {
    return this.request<T>({ ...options, url, method: 'patch', data });
  }
}

// for the requests to absolute URLs
const http = new HttpClient();

export default http;
