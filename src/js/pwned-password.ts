import c2c from '@/js/apis/c2c';

// Whether a password appears in data breaches (Have I Been Pwned), to warn when it is set: the API does not refuse
// it. Only the first 5 characters of its SHA-1 are sent, to the API, which asks HIBP (k-anonymity): the password
// never leaves the browser, and the address of the user never reaches HIBP.

// the suffixes of the prefixes asked, per page load; undefined when the API could not answer
const ranges = new Map<string, Promise<Set<string> | undefined>>();

async function sha1(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

// `SUFFIX:COUNT` lines; the lines of the padding have a count of 0
export function parseRange(text: string): Set<string> {
  const suffixes = new Set<string>();
  for (const line of text.split(/\r?\n/)) {
    const [suffix, count] = line.trim().split(':');
    if (suffix && Number(count) > 0) {
      suffixes.add(suffix.toUpperCase());
    }
  }
  return suffixes;
}

function fetchRange(prefix: string): Promise<Set<string> | undefined> {
  return new Promise((resolve) => {
    c2c.userProfile.pwnedRange(prefix).then(
      (response) => resolve(parseRange(String(response.data))),
      () => resolve(undefined)
    );
  });
}

function range(prefix: string): Promise<Set<string> | undefined> {
  let suffixes = ranges.get(prefix);
  if (!suffixes) {
    suffixes = fetchRange(prefix);
    ranges.set(prefix, suffixes);
    // asked again next time without an answer: the API may answer then (429, HIBP unavailable)
    void suffixes.then((known) => {
      if (known === undefined) {
        ranges.delete(prefix);
      }
    });
  }
  return suffixes;
}

// true if breached, false if not, undefined if unknown (no answer, or no Web Crypto outside a secure context)
export default async function isPasswordPwned(password: string): Promise<boolean | undefined> {
  if (!password || !globalThis.crypto?.subtle) {
    return undefined;
  }
  const hash = await sha1(password);
  const suffixes = await range(hash.slice(0, 5));
  return suffixes === undefined ? undefined : suffixes.has(hash.slice(5));
}
