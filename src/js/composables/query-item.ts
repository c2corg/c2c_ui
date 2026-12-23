// The value of a list filter, read from and written to the URL query
import { computed } from 'vue';
import { type LocationQueryRaw, type LocationQueryValue, useRoute, useRouter } from 'vue-router';

import type Field from '@/js/constants/Field';

export type QueryItemOptions = {
  // another key of the query than the one of the field (the filters of the overlays of the map, which are not those of
  // the page: they must not search its documents). The field then does not belong to a list: no page to reset, and
  // the URL is replaced, not added to the history
  key?: () => string | undefined;
  // what the value is, when it is not what the field reads in the URL (Field.urlToValue)
  read?: () => unknown;
};

export function useQueryItem(getField: () => Field, options: QueryItemOptions = {}) {
  const route = useRoute();
  const router = useRouter();
  const getKey = () => options.key?.() ?? (getField().url as string);

  const urlValue = computed<LocationQueryValue | LocationQueryValue[] | undefined>({
    get: () => route.query[getKey()],
    set(value) {
      const field = getField();
      const url = getKey();
      const query: LocationQueryRaw = { ...route.query };
      query[url] = value === field.defaultUrlQuery ? undefined : value;

      if (query[url] !== route.query[url]) {
        if (options.key?.() === undefined) {
          // we always reset offset to first page
          query.offset = undefined;
          router.push({ query });
        } else {
          router.replace({ query });
        }
      }
    },
  });

  const value = computed({
    get: () => (options.read ? options.read() : getField().urlToValue(urlValue.value)),
    set(value: unknown) {
      urlValue.value = getField().valueToUrl(value) as string;
    },
  });

  return { urlValue, value };
}
