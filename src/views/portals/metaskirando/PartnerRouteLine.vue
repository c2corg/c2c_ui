<template>
  <!-- a route of another site, as a line of the boxes of the documents: the title, the site, the outings of the window -->
  <div class="partner-route-line" data-test="partner-route">
    <component
      :is="route.url ? 'a' : 'span'"
      v-bind="linkProps"
      class="partner-route-title has-hover-background"
      data-test="partner-route-title"
    >
      {{ title }}
      <fa-icon v-if="route.url" icon="external-link-alt" class="external-icon" />
    </component>
    <source-badge :source="route.source" :title="route.credit.site" :site-name="route.credit.site" />
    <span class="has-text-normal has-text-grey" :title="$gettext('The outings of the last year')">
      <activities :activities="route.activities" class="is-size-4 has-text-secondary icon-activities" />
      &hairsp;&bull;&hairsp;
      {{ $ngettext('%{n} outing', '%{n} outings', route.outing_count) }}
      &hairsp;&bull;&hairsp;
      {{ route.last_outing_date }}
    </span>
    <!-- the route of c2c it is, when the box does not list it -->
    <span v-if="showMatch && route.match" class="has-text-normal" data-test="partner-route-match">
      &hairsp;&rarr;&hairsp;
      <router-link :to="{ name: 'route', params: { id: route.match.document_id } }">
        {{ route.match.title ?? route.match.document_id }}
      </router-link>
    </span>
  </div>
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
  // the c2c route it matches, as a link
  showMatch: {
    type: Boolean,
    default: false,
  },
});

const { $gettext } = useGlobalProperties();

// the API gives no title to a route its site names nothing
const title = computed(() => props.route.title || $gettext('Route on %{site}', { site: props.route.credit.site }));

const linkProps = computed(() =>
  props.route.url
    ? {
        href: props.route.url,
        target: '_blank',
        rel: 'noopener external',
        title: $gettext('Open on %{site}', { site: props.route.credit.site }),
      }
    : {}
);
</script>

<style scoped>
.partner-route-line {
  line-height: 1.4rem;
}

/* as small as the badges of a c2c outing line */
.partner-route-line :deep(.source-badge) {
  height: 1.4em;
  margin: 0 0.35em;
  padding: 0 0.5em;
  font-size: 0.7rem;
  vertical-align: text-bottom;
}

.external-icon {
  margin-left: 0.35em;
  font-size: 0.75em;
  color: var(--c2c-grey-light);
}
</style>
