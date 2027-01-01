<template>
  <!-- under the title of the routes listing, while it shows a search by public transport: not to get lost -->
  <p
    v-if="search && search.origin === activeSearch?.origin && search.date === activeSearch?.date"
    class="itinevert-summary"
  >
    <fa-icon icon="bus" aria-hidden="true" />
    <span>{{ summary }}</span>
    <router-link :to="{ name: 'itinevert' }" class="itinevert-summary-back">
      <fa-icon icon="arrow-left" aria-hidden="true" />
      {{ $gettext('Back to Itinévert') }}
    </router-link>
  </p>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';

import { useGlobalProperties } from '@/js/composables/global-properties';
import { useItinevertSearch } from '@/js/composables/itinevert-search';
import { ITINEVERT_QUERY_KEY, parseQueryValue } from '@/js/itinevert-search';

const props = defineProps<{
  /** The number of routes of the listing, once loaded */
  total?: number;
}>();

const { $gettext, $ngettext, $language } = useGlobalProperties();
const route = useRoute();
const { search } = useItinevertSearch();

// the summary is that of the search of the url: not of the previous one, still shown while the next one loads
const activeSearch = computed(() => parseQueryValue(route.query[ITINEVERT_QUERY_KEY]));

const summary = computed(() => {
  const answer = search.value;
  if (!answer) {
    return '';
  }
  const day = new Date(`${answer.date}T12:00:00Z`).toLocaleDateString(
    $language.current?.replace('_', '-') ?? undefined,
    {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      timeZone: 'UTC',
    }
  );
  const from = $gettext('From %{hub}, on %{day}', { hub: answer.origin_name ?? '', day });
  if (props.total === undefined) {
    return from;
  }
  return `${from}: ${$ngettext(
    '%{n} route reachable by public transport',
    '%{n} routes reachable by public transport',
    props.total
  )}`;
});
</script>

<style scoped>
.itinevert-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.75rem;
  margin: 0.25rem 0 0.5rem;
  font-weight: 600;
}

.itinevert-summary-back {
  font-weight: normal;
}
</style>
