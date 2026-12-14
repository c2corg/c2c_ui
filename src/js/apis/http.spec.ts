import { afterEach, describe, expect, it, vi } from 'vitest';

import http, { buildUrl, HttpClient, HttpError, isHttpError, type UploadProgress } from './http';
import { fetchAnswer } from './http-test-utils';

// fetch answering in turn the given answers, recording the requests
const stubFetch = (...answers: (Response | Error)[]) => {
  const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(() => {
    const answer = answers.shift() ?? fetchAnswer('');
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
};

const sentHeaders = (fetch: ReturnType<typeof stubFetch>, call = 0) => new Headers(fetch.mock.calls[call][1]?.headers);

describe('buildUrl', () => {
  // the URLs axios built for the same requests
  it('serializes the params as axios did', () => {
    expect(
      buildUrl({
        baseURL: 'https://api.test',
        url: '/routes',
        params: {
          act: 'skitouring',
          bbox: '1,2,3,4',
          q: 'mont blanc & co / été',
          offset: 0,
          a: ['x', null, 'y z'],
          b: null,
          c: undefined,
          d: true,
        },
      })
    ).toBe(
      'https://api.test/routes?act=skitouring&bbox=1,2,3,4&q=mont+blanc+%26+co+%2F+%C3%A9t%C3%A9&offset=0' +
        '&a%5B%5D=x&a%5B%5D=y+z&d=true'
    );
    expect(buildUrl({ url: '/p', params: { dt: new Date(0), o: { x: 1 }, arr: [[1, 2]] } })).toBe(
      '/p?dt=1970-01-01T00:00:00.000Z&o%5Bx%5D=1&arr%5B0%5D%5B0%5D=1&arr%5B0%5D%5B1%5D=2'
    );
    expect(buildUrl({ url: '/p', params: new URLSearchParams({ a: 'x y', b: ',' }) })).toBe('/p?a=x+y&b=%2C');
  });

  it('joins the base URL and the url, unless absolute', () => {
    expect(buildUrl({ baseURL: 'https://api.test/', url: '/routes' })).toBe('https://api.test/routes');
    expect(buildUrl({ baseURL: 'https://api.test', url: 'routes' })).toBe('https://api.test/routes');
    expect(buildUrl({ baseURL: 'https://api.test', url: 'https://other.test/u' })).toBe('https://other.test/u');
    expect(buildUrl({ baseURL: 'https://api.test', url: '/r?x=1#top', params: { y: 2 } })).toBe(
      'https://api.test/r?x=1&y=2'
    );
  });
});

describe('buildUrl, with a fragment', () => {
  // as axios: the fragment is left out, and its '?' is not a query
  it('adds the params after the URL without its fragment', () => {
    expect(buildUrl({ url: '/r#section?detail', params: { y: 2 } })).toBe('/r?y=2');
    expect(buildUrl({ url: '/r?x=1#top', params: { y: 2 } })).toBe('/r?x=1&y=2');
  });
});

describe('HttpClient', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('gets JSON, with the headers of the instance and of the request', async () => {
    const fetch = stubFetch(fetchAnswer({ id: 1 }, { headers: { 'Retry-After': '3' } }));
    const client = new HttpClient({ baseURL: 'https://api.test' });
    client.defaults.headers.Authorization = 'JWT token="t"';

    const response = await client.get('/routes/1', { params: { l: 'fr' }, headers: { 'X-Test': 'yes' } });

    expect(response).toMatchObject({ data: { id: 1 }, status: 200, headers: { 'retry-after': '3' } });
    expect(fetch.mock.calls[0][0]).toBe('https://api.test/routes/1?l=fr');
    expect(fetch.mock.calls[0][1]).toMatchObject({ method: 'GET', body: undefined, credentials: 'same-origin' });
    const headers = sentHeaders(fetch);
    expect(headers.get('Accept')).toBe('application/json, text/plain, */*');
    expect(headers.get('Authorization')).toBe('JWT token="t"');
    expect(headers.get('X-Test')).toBe('yes');
    // the error handlers read the headers sent
    expect(response.config.headers?.Authorization).toBe('JWT token="t"');
  });

  it('keeps an answer that is not JSON as text, and text as text when asked', async () => {
    stubFetch(fetchAnswer('<html>'), fetchAnswer('{"a":1}'), fetchAnswer(''));

    expect((await http.get('https://api.test/page')).data).toBe('<html>');
    expect((await http.get('https://api.test/range', { responseType: 'text' })).data).toBe('{"a":1}');
    expect((await http.get('https://api.test/empty')).data).toBe('');
  });

  it('sends an object as JSON, and FormData and URLSearchParams as they are', async () => {
    const fetch = stubFetch();
    const form = new FormData();
    const search = new URLSearchParams({ a: '1' });

    await http.post('https://api.test/json', { a: [1] });
    await http.post('https://api.test/form', form, { headers: { 'Content-Type': undefined } });
    await http.put('https://api.test/search', search);
    await http.delete('https://api.test/associations', { data: { parent_id: 1 } });

    expect(fetch.mock.calls[0][1]).toMatchObject({ method: 'POST', body: '{"a":[1]}' });
    expect(sentHeaders(fetch, 0).get('Content-Type')).toBe('application/json');
    // the browser gives their Content-Type
    expect(fetch.mock.calls[1][1]?.body).toBe(form);
    expect(sentHeaders(fetch, 1).has('Content-Type')).toBe(false);
    expect(fetch.mock.calls[2][1]).toMatchObject({ method: 'PUT', body: search });
    expect(fetch.mock.calls[3][1]).toMatchObject({ method: 'DELETE', body: '{"parent_id":1}' });
  });

  it('sends the cookies of another origin with withCredentials', async () => {
    const fetch = stubFetch();
    await http.get('https://forum.test/session/current.json', { withCredentials: true });
    expect(fetch.mock.calls[0][1]?.credentials).toBe('include');
  });

  it('rejects an answer out of 2xx with its response', async () => {
    stubFetch(
      fetchAnswer({ errors: [{ description: 'Invalid token' }] }, { status: 401 }),
      fetchAnswer('Bad gateway', { status: 502 })
    );
    const client = new HttpClient({ baseURL: 'https://api.test' });

    const error = await client.post('/users/login', { a: 1 }).catch((error: unknown) => error);
    expect(isHttpError(error)).toBe(true);
    expect(error).toMatchObject({
      message: 'Request failed with status code 401',
      code: 'ERR_BAD_REQUEST',
      config: { method: 'post', url: '/users/login' },
      response: { status: 401, data: { errors: [{ description: 'Invalid token' }] } },
    });

    await expect(client.get('/routes')).rejects.toMatchObject({
      code: 'ERR_BAD_RESPONSE',
      response: { status: 502, data: 'Bad gateway' },
    });
  });

  it('rejects without response on a network error, or when cancelled', async () => {
    stubFetch(new TypeError('Failed to fetch'));
    const failed = await http.get('https://api.test/routes').catch((error: unknown) => error);
    expect(failed).toBeInstanceOf(HttpError);
    expect(failed).toMatchObject({ message: 'Network Error', code: 'ERR_NETWORK', response: undefined });

    const controller = new AbortController();
    controller.abort();
    stubFetch(new DOMException('aborted', 'AbortError'));
    await expect(http.get('https://api.test/routes', { signal: controller.signal })).rejects.toMatchObject({
      message: 'canceled',
      code: 'ERR_CANCELED',
    });
  });

  it('passes the errors through its handlers, in order', async () => {
    stubFetch(fetchAnswer('', { status: 401 }), fetchAnswer({ ok: true }));
    const client = new HttpClient({ baseURL: 'https://api.test' });
    const seen: string[] = [];
    client.onError((error) => {
      seen.push('first');
      return client.request({ ...(error as HttpError).config, headers: { Authorization: 'new' } });
    });
    client.onError((error) => {
      seen.push('second');
      return Promise.reject(error);
    });

    await expect(client.get('/users/account')).resolves.toMatchObject({ data: { ok: true } });
    // the second request went through both handlers, without error
    expect(seen).toEqual(['first']);
  });
});

// what the client uses of XMLHttpRequest
class FakeXhr {
  static last: FakeXhr;
  upload: { onprogress?: (event: { loaded: number; total: number; lengthComputable: boolean }) => void } = {};
  onload?: () => void;
  onerror?: () => void;
  onabort?: () => void;
  withCredentials = false;
  status = 0;
  statusText = '';
  responseText = '';
  opened: [string, string] | null = null;
  headers: Record<string, string> = {};
  body: unknown;

  constructor() {
    FakeXhr.last = this;
  }

  open(method: string, url: string) {
    this.opened = [method, url];
  }

  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }

  getAllResponseHeaders() {
    return 'content-type: application/json\r\nx-test: a: b\r\n';
  }

  send(body: unknown) {
    this.body = body;
  }

  abort() {
    this.onabort?.();
  }
}

describe('HttpClient, as axios', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('gives the method of a request without one in its config: get', async () => {
    stubFetch(fetchAnswer('', { status: 500 }));
    const error = await new HttpClient().request({ url: 'https://api.test/routes' }).catch((e: unknown) => e);
    expect((error as HttpError).config.method).toBe('get');
  });

  it('lets a header of the request replace the same of the instance, whatever its case', async () => {
    const fetch = stubFetch(fetchAnswer('{}'), fetchAnswer('{}'));
    const client = new HttpClient();
    await client.get('https://api.test/a', { headers: { accept: undefined } });
    expect(sentHeaders(fetch).has('Accept')).toBe(false);
    await client.get('https://api.test/a', { headers: { accept: 'text/csv' } });
    expect(sentHeaders(fetch, 1).get('Accept')).toBe('text/csv');
  });

  it('sends again the body it sent, not the object as the caller changed it since', async () => {
    const fetch = stubFetch(fetchAnswer('', { status: 401 }), fetchAnswer('{}'));
    const client = new HttpClient();
    client.onError((error) =>
      isHttpError(error) && error.response?.status === 401 ? client.request(error.config) : Promise.reject(error)
    );
    const document = { grade: '6a' };
    const saved = client.put('https://api.test/routes/1', document);
    document.grade = '6A';
    await saved;
    expect(fetch.mock.calls[1][1]?.body).toBe('{"grade":"6a"}');
    expect(sentHeaders(fetch, 1).get('Content-Type')).toBe('application/json');
  });
});

describe('an upload with progress', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('goes through XMLHttpRequest, telling its progress', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXhr);
    const progress: UploadProgress[] = [];
    const form = new FormData();
    const client = new HttpClient({ baseURL: 'https://api.test' });
    client.defaults.headers.Authorization = 'JWT token="t"';

    const request = client.post('https://images.test/upload', form, { onUploadProgress: (p) => progress.push(p) });
    const xhr = FakeXhr.last;
    expect(xhr.opened).toEqual(['POST', 'https://images.test/upload']);
    expect(xhr.body).toBe(form);
    expect(xhr.headers).toEqual({ accept: 'application/json, text/plain, */*', authorization: 'JWT token="t"' });

    xhr.upload.onprogress!({ loaded: 5, total: 10, lengthComputable: true });
    xhr.upload.onprogress!({ loaded: 7, total: 0, lengthComputable: false });
    Object.assign(xhr, { status: 200, statusText: 'OK', responseText: '{"filename":"a.jpg"}' });
    xhr.onload!();

    await expect(request).resolves.toMatchObject({
      status: 200,
      data: { filename: 'a.jpg' },
      headers: { 'content-type': 'application/json', 'x-test': 'a: b' },
    });
    expect(progress).toEqual([{ loaded: 5, total: 10 }, { loaded: 7 }]);
  });

  it('rejects on an error of the server, or of the network', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXhr);
    const onUploadProgress = () => {};

    const failed = http.post('https://images.test/upload', new FormData(), { onUploadProgress });
    Object.assign(FakeXhr.last, { status: 500, responseText: 'oops' });
    FakeXhr.last.onload!();
    await expect(failed).rejects.toMatchObject({ code: 'ERR_BAD_RESPONSE', response: { status: 500, data: 'oops' } });

    const lost = http.post('https://images.test/upload', new FormData(), { onUploadProgress });
    FakeXhr.last.onerror!();
    await expect(lost).rejects.toMatchObject({ code: 'ERR_NETWORK', response: undefined });
  });

  it('sends nothing when cancelled before, as fetch', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXhr);
    const sentBefore = FakeXhr.last;
    const controller = new AbortController();
    controller.abort();
    const upload = http.post('https://images.test/upload', new FormData(), {
      onUploadProgress: () => {},
      signal: controller.signal,
    });
    await expect(upload).rejects.toMatchObject({ code: 'ERR_CANCELED' });
    expect(FakeXhr.last).toBe(sentBefore);
  });
});
