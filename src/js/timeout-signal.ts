// A signal that aborts after ms milliseconds, as AbortSignal.timeout does. That one needs Safari 16, and iOS 15 is
// among the browsers kept (.browserslistrc): there, calling it threw before the request was sent. Same reason
// (a TimeoutError), so the callers tell a timeout from another abort the same way
export function timeoutSignal(ms: number): AbortSignal {
  if (typeof AbortSignal.timeout === 'function') {
    return AbortSignal.timeout(ms);
  }
  const controller = new AbortController();
  setTimeout(() => controller.abort(new DOMException('signal timed out', 'TimeoutError')), ms);
  return controller.signal;
}
