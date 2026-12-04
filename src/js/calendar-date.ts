// A date as people read it. A day alone ('2026-11-28', an outing's date) is that day everywhere: read as UTC midnight
// and shown in the local time zone, it would be the day before west of Greenwich
export function formatDay(
  value: string | number,
  locale: string | undefined,
  options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }
) {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Date(`${value}T00:00:00Z`).toLocaleDateString(locale, { ...options, timeZone: 'UTC' });
  }
  return new Date(value).toLocaleDateString(locale, options);
}
