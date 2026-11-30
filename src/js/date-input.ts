// The native date inputs (<input type="date">) give their value as YYYY-MM-DD, whatever the language of the browser, but
// as soon as the three parts of the date have a value: while the year is typed, digit after digit, they give
// 0002-11-30, 0020-11-30, 0202-11-30, then 2026-11-30, each with an input and (Chromium) a change event. And as their
// fields follow the order of the browser's language, not the site's (mm/dd/yyyy in an English browser), a date typed
// in another order can end up with a five digit year (12026-03-01), which the API ignores.

// the bounds to give the inputs: the browser shows the dates out of them as invalid, its picker doesn't offer them
export const DATE_INPUT_MIN = '1000-01-01';
export const DATE_INPUT_MAX = '9999-12-31';

// In the languages which write the year first (hu, zh_CN, eu...), the day is typed last: its first digit already makes a
// whole date (2026-11-03 before 2026-11-30). The searches wait for the input to be still for this time (ms)
export const DATE_INPUT_SEARCH_DELAY = 500;

const COMPLETE_DATE = /^[1-9]\d{3}-\d{2}-\d{2}$/;

// whether the value of a date input is a whole date, not one which year is still typed (or wrong)
export function isCompleteDate(value: string | null | undefined): value is string {
  return COMPLETE_DATE.test(value ?? '');
}

// whether the value of a date input is final: a whole date, or none (cleared), so what a search can be run with
export function isSettledDate(value: string | null | undefined): boolean {
  return !value || isCompleteDate(value);
}
