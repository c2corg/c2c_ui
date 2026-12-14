// Answers of the HTTP client (http.ts) for the specs
import type { HttpResponse } from './http';

/** A response of the HTTP client, with its data, and a status 200 unless given */
export const httpResponse = <T>({
  data,
  status = 200,
  headers = {},
}: {
  data: T;
  status?: number;
  headers?: Record<string, string>;
}): HttpResponse<T> => ({ data, status, statusText: '', headers, config: {} });

/** An answer of fetch: its body is the JSON of data, unless a string */
export const fetchAnswer = (data: unknown, { status = 200, headers = {} } = {} as Partial<ResponseInit>) =>
  new Response(typeof data === 'string' ? data : JSON.stringify(data), { status, headers });
