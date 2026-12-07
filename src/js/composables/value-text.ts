import { useGlobalProperties } from './global-properties';

import common from '@/js/constants/common.json';

/**
 * The text of a value of a common attribute, `context` being the attribute (the `i18nContext` of a field): its
 * translation; for the months (jan, feb...), their names in the current language, as dayjs gives them (the month codes
 * are not messages to translate).
 */
export function useValueText() {
  const { $gettext, $dateUtils } = useGlobalProperties();

  return (value: string, context?: string): string => {
    if (context === 'months') {
      const index = common.attributes.months.indexOf(value);
      return index === -1 ? value : $dateUtils.month(index);
    }
    return $gettext(value, context);
  };
}
