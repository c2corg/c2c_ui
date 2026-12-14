// For the specs: $gettext and $ngettext in English, the placeholders filled as the language store does
import { interpolate, type MessageParams } from './translations';

export function fakeGettext(msgid: string, msgctxt?: string | MessageParams, params?: MessageParams): string {
  return interpolate(msgid, typeof msgctxt === 'object' ? msgctxt : params);
}

export function fakeNgettext(msgid: string, msgidPlural: string, n: number, params?: MessageParams): string {
  return interpolate(n === 1 ? msgid : msgidPlural, { n, ...params });
}
