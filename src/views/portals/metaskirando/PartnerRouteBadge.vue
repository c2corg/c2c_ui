<template>
  <!-- the same route on another site, next to the route of c2c it matches: the site and its outings of the window -->
  <component
    :is="route.url ? 'a' : 'span'"
    v-bind="linkProps"
    class="partner-route-badge"
    data-test="partner-route-badge"
  >
    <source-badge :source="route.source" :site-name="route.credit.site" />
    <span class="count has-text-grey">{{ route.outing_count }}</span>
  </component>
</template>

<script setup lang="ts">
import { computed, type PropType } from 'vue';

import SourceBadge from './SourceBadge.vue';

import type { PartnerRoute } from '@/js/apis/partner-outings-service';
import { useGlobalProperties } from '@/js/composables/global-properties';

const props = defineProps({
  route: {
    type: Object as PropType<PartnerRoute>,
    required: true,
  },
});

const { $ngettext } = useGlobalProperties();

const linkProps = computed(() => ({
  title: $ngettext(
    '%{n} outing of the last year on %{site}',
    '%{n} outings of the last year on %{site}',
    props.route.outing_count,
    {
      site: props.route.credit.site,
    }
  ),
  ...(props.route.url ? { href: props.route.url, target: '_blank', rel: 'noopener external' } : {}),
}));
</script>

<style scoped>
.partner-route-badge {
  white-space: nowrap;
}

.partner-route-badge :deep(.source-badge) {
  height: 1.4em;
  padding: 0 0.5em;
  font-size: 0.7rem;
  vertical-align: text-bottom;
}

.count {
  margin-left: 0.25em;
  font-size: 0.75rem;
}
</style>
