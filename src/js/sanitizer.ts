// DOMPurify (sanitize-html.ts) is out of the JS the first render waits for: it is loaded just after it (main.ts), or by
// the first content to sanitize if that comes first. Everything sanitized at startup (a wiki text, the announcement of
// the forum, a help article) comes later from an API anyway
type Sanitizer = typeof import('./sanitize-html');

let loading: Promise<Sanitizer> | undefined;

export function loadSanitizer(): Promise<Sanitizer> {
  loading ??= import('./sanitize-html').catch((error: unknown) => {
    // asked again next time, e.g. back online
    loading = undefined;
    throw error;
  });
  return loading;
}
