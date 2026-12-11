<template>
  <!-- a route of another site, as a line of the boxes of the documents: the title, then what a c2c route line shows,
       the site and the arrow of a page on another site at the end (PrettyPartnerOutingLink): all of it is the link -->
  <div data-test="partner-route">
    <component
      :is="route.url ? 'a' : 'span'"
      v-bind="linkProps"
      class="partner-route-line has-hover-background"
      :class="{ 'is-external': route.url }"
    >
      <span data-test="partner-route-title">{{ title }}</span>
      <activities :activities="route.activities" class="is-size-4 has-text-secondary icon-activities" />
      <!-- as PrettyRoute: the comma follows the height, with no space before it -->
      <span v-if="route.height_diff_up" class="has-text-normal is-nowrap" :title="$gettext('height_diff_up')"
        >+{{ route.height_diff_up }}&#8202;m,</span
      >
      <span
        v-if="route.orientations?.length && route.orientations.length < 3"
        :title="$gettext('orientations')"
        class="has-text-normal"
      >
        {{ route.orientations.join(', ') }},
      </span>
      <span v-if="skiRating" :title="$gettext('ski_rating')" class="has-text-normal" data-test="partner-route-rating">
        {{ skiRating }}
      </span>
      <source-badge :source="route.source" :title="route.credit.site" :site-name="route.credit.site" />
      <fa-icon v-if="route.url" icon="external-link-alt" class="external-icon" data-test="external" />
    </component>
    <!-- the route of c2c it is, when the box does not list it -->
    <div v-if="showMatch && route.match" class="partner-route-match has-text-normal" data-test="partner-route-match">
      &rarr;
      <router-link :to="{ name: 'route', params: { id: route.match.document_id } }">
        {{ route.match.title ?? route.match.document_id }}
      </router-link>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, type PropType } from 'vue';

import SourceBadge from './SourceBadge.vue';
import { skiRatingRange } from './other-sites';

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

const skiRating = computed(() => skiRatingRange(props.route.ski_rating_min, props.route.ski_rating_max));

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
  display: block;
  line-height: 1.4rem;
}

.partner-route-match {
  padding-left: 1.5em;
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

.icon-activities {
  line-height: 1;
}

.external-icon {
  margin-left: 0.35em;
  font-size: 0.75em;
  color: var(--c2c-grey-light);
}
</style>
