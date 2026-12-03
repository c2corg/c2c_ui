/**
 * An address of another site, from data we do not write (map layers of other services...), to link to: an http(s) one
 * only, else none. Another scheme (javascript:, data:...) would run in our page when the link is followed.
 */
export function httpUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const url = value.trim();
  return /^https?:\/\//i.test(url) ? url : undefined;
}
