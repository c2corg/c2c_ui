// How the page of the conditions writes its days and figures
import type { AvalancheTrend } from '@/js/apis/avalanche-bulletin-service';
import { formatDay } from '@/js/calendar-date';

/** The locale of Intl for a language of the UI (zh_CN is not one: zh-CN is) */
export const intlLocale = (language: string) => language.replace('_', '-');

export const shortDay = (day: string, language: string) =>
  formatDay(day, intlLocale(language), { day: 'numeric', month: 'short' });

export const longDay = (day: string, language: string) =>
  formatDay(day, intlLocale(language), { weekday: 'long', day: 'numeric', month: 'long' });

/** A range stays a range: "13–28", "5" when both ends are the same */
export const range = (min: number, max: number) => (min === max ? String(min) : `${min}–${max}`);

export function countryName(code: string, language: string): string {
  try {
    return new Intl.DisplayNames([intlLocale(language)], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

export const TREND_ICONS: Record<AvalancheTrend, string> = {
  increasing: 'arrow-up',
  decreasing: 'arrow-down',
  steady: 'arrow-right',
};

export function trendLabel($gettext: (text: string, context: string) => string, trend: AvalancheTrend): string {
  return {
    increasing: $gettext('Increasing', 'avalanche danger trend'),
    decreasing: $gettext('Decreasing', 'avalanche danger trend'),
    steady: $gettext('Steady', 'avalanche danger trend'),
  }[trend];
}
