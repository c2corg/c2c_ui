// Photographers write short exposures as 1/N s (EXIF stores them as such a fraction),
// and longer ones in seconds with at most one decimal.
const FRACTION_BELOW_SECONDS = 0.3;

/** Format an exposure time in seconds the way cameras show it: 1/2200 s, 0.5 s, 2 s. */
export function formatExposureTime(seconds: number): string {
  if (seconds > 0 && seconds < FRACTION_BELOW_SECONDS) {
    return `1/${Math.round(1 / seconds)} s`;
  }

  return `${Math.round(seconds * 10) / 10} s`;
}
