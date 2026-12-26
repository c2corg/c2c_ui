<template>
  <!-- the row: its link takes the whole row but the GPX link, a sibling of it (a link cannot hold another) -->
  <div
    class="partner-outing-row is-flex has-hover-background"
    :class="{ 'has-conditions': conditions, 'is-flowing': flowing }"
  >
    <component
      :is="isPartner ? 'a' : 'router-link'"
      v-bind="linkProps"
      class="partner-outing-link has-text-normal"
      :class="{ 'is-flex': !flowing }"
      data-test="outing-link"
    >
      <activities :activities="outing.activities" class="is-size-3 activity-icons" />
      <span class="partner-outing-main">
        <span v-if="isNew" class="tag is-warning is-light outing-new" data-test="new">{{ $gettext('New') }}</span>
        <span class="outing-title has-text-weight-bold">{{ outing.title }}</span>
        <span v-if="rating" class="outing-rating"> &bull; {{ rating }}</span>
        <span v-if="area" class="is-size-7 is-italic outing-area">{{ area.title }}</span>
        <fa-icon
          v-if="approximate"
          icon="map-marker-alt"
          class="is-size-7 outing-approximate"
          data-test="approximate"
          :title="$gettext('Approximate location')"
        />
        <span v-if="!flowing" class="is-size-7 outing-credit">{{ credit }}</span>
      </span>
      <span class="outing-side">
        <fa-icon
          v-if="outing.has_track"
          icon="route"
          class="is-size-7 track-icon"
          data-test="track"
          :title="$gettext('Track shown on the map')"
        />
        <source-badge :source="outing.source" :title="outing.credit.site" :site-name="outing.credit.site" />
        <fa-icon v-if="isPartner" icon="external-link-alt" class="external-icon" />
      </span>
      <!-- flowing, the credit closes the block, under the badge -->
      <span v-if="flowing" class="is-size-7 outing-credit">{{ credit }}</span>
    </component>
    <a
      v-if="gpxUrl"
      :href="gpxUrl"
      target="_blank"
      rel="noopener noreferrer"
      class="gpx-link is-size-7"
      data-test="gpx"
      :title="$gettext('GPX track')"
    >
      <fa-icon icon="download" />
      GPX
    </a>
    <!-- the conditions of an outing of c2c, under its line: clamped to 2 lines, unfolded by a click -->
    <div
      v-if="conditions"
      class="outing-conditions"
      :class="{ 'is-unfolded': unfolded }"
      role="button"
      tabindex="0"
      :aria-expanded="unfolded"
      data-test="conditions"
      @click="unfolded = !unfolded"
      @keydown.enter.self.prevent="unfolded = !unfolded"
      @keydown.space.self.prevent="unfolded = !unfolded"
    >
      <div class="outing-conditions-text">
        <span v-html="renderInlineMarkdown(conditions.text)" />
        <router-link
          v-if="unfolded && conditions.truncated"
          :to="{ name: 'outing', params: { id: outing.document_id } }"
          class="outing-conditions-more"
          data-test="conditions-more"
          @click.stop
          >…</router-link
        >
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, type PropType, ref } from 'vue';

import SourceBadge from './SourceBadge.vue';
import { skiRatingRange } from './other-sites';
import { outingConditions } from './outing-conditions';
import { isApproximate } from './partner-outings-map';

import type { PartnerOuting } from '@/js/apis/partner-outings-service';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { renderInlineMarkdown } from '@/js/inline-markdown';

const props = defineProps({
  outing: {
    type: Object as PropType<PartnerOuting>,
    required: true,
  },
  // no source showed it at its previous visit
  isNew: {
    type: Boolean,
    default: false,
  },
  // the conditions of the outings of c2c under their line, when they have some
  showConditions: {
    type: Boolean,
    default: false,
  },
  // on a phone, no columns: the row flows as one block of text (/metaskirando)
  flowOnMobile: {
    type: Boolean,
    default: false,
  },
});

const globals = useGlobalProperties();
const { $gettext } = globals;

const flowing = computed(() => props.flowOnMobile && globals.$screen.isMobile);

const conditions = computed(() => (props.showConditions ? outingConditions(props.outing) : null));
const unfolded = ref(false);

// the outings of c2c stay in the site, the others open the page of the partner site in a new tab
const isPartner = computed(() => props.outing.source !== 'c2c' && !!props.outing.url);

// the position of the outing is the summit or the middle of its area, not where it started
const approximate = computed(() => isApproximate(props.outing));

// the GPX file of the track, only from an https URL; it opens in a new tab, without opening the row's link
const gpxUrl = computed(() => {
  const url = props.outing.gpx_url;
  return url && /^https:\/\/[^\s]+$/i.test(url) ? url : null;
});

const site = computed(() => props.outing.credit.site);

const linkProps = computed(() =>
  isPartner.value
    ? {
        href: props.outing.url,
        target: '_blank',
        rel: 'noopener external',
        title: $gettext('Open on {site}').replace('{site}', site.value),
      }
    : { to: { name: 'outing', params: { id: props.outing.document_id } } }
);

// the rating as the source writes it, else the range of ski ratings
const rating = computed(() => {
  const { rating } = props.outing;
  if (!rating) {
    return null;
  }
  if (rating.raw) {
    return rating.raw;
  }
  return skiRatingRange(rating.ski_rating_min, rating.ski_rating_max);
});

// the first mountain range, else the first area
const area = computed(() => props.outing.areas.find((a) => a.area_type === 'range') ?? props.outing.areas[0]);

// the licence of the sources asks for the credit on every row
const credit = computed(() => {
  const author = props.outing.author?.name;
  return author
    ? $gettext('By {author} on {site}').replace('{author}', author).replace('{site}', site.value)
    : $gettext('On {site}').replace('{site}', site.value);
});
</script>

<style scoped>
.partner-outing-row {
  align-items: center;
  gap: 0.5em;
}

.partner-outing-link {
  flex-grow: 1;
  min-width: 0;
  align-items: center;
  padding: 4px 0;
}

.activity-icons {
  line-height: 1;
  display: flex;
  flex-wrap: nowrap;
}

.partner-outing-main {
  flex-grow: 1;
  padding-left: 3px;
  padding-right: 3px;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  column-gap: 0.4em;
}

.outing-area:before {
  content: '\2022\00a0';
}

.outing-approximate {
  color: var(--c2c-grey-light);
}

.outing-credit {
  flex-basis: 100%;
  color: var(--c2c-grey-light);
}

.outing-side {
  display: flex;
  align-items: center;
  gap: 0.5em;
}

.gpx-link {
  white-space: nowrap;
  color: var(--c2c-grey-light);
}

.gpx-link:hover {
  color: var(--c2c-primary-text);
}

.track-icon,
.external-icon {
  color: var(--c2c-grey-light);
}

/* the conditions on a line of their own: the link shrinks before the GPX link goes to the next line */
.partner-outing-row.has-conditions {
  flex-wrap: wrap;
  row-gap: 0;
}

.has-conditions .partner-outing-link {
  flex-basis: 0;
}

.outing-conditions {
  flex-basis: 100%;
  margin: 0 0 0.4rem 0.75rem;
  padding: 0.3rem 0.6rem;
  border-left: 3px solid var(--c2c-secondary);
  background: rgba(255, 153, 51, 0.08);
  cursor: pointer;
  overflow-wrap: anywhere;
}

.outing-conditions-text {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
}

.is-unfolded .outing-conditions-text {
  display: block;
  -webkit-line-clamp: unset;
  line-clamp: unset;
}

.outing-conditions-more {
  margin-left: 0.25em;
  font-weight: bold;
}

/* flowing: the icons, title, rating, area and badge are one text over the whole width, wrapping where it has to; the
   credit is under it, and the GPX link, out of the link of the row, on its own line */
.partner-outing-row.is-flowing {
  flex-wrap: wrap;
  row-gap: 0;
}

.partner-outing-row.is-flowing .partner-outing-link {
  flex-basis: 100%;
}

.is-flowing .activity-icons {
  display: inline-flex;
  vertical-align: middle;
  margin-right: 0.3em;
  font-size: var(--c2c-size-4) !important;
}

.is-flowing .partner-outing-main {
  display: inline;
  padding: 0;
}

.is-flowing .outing-new {
  margin-right: 0.4em;
}

/* boxes of their own: a line can break before each, and they are spaced */
.is-flowing .outing-rating,
.is-flowing .outing-area,
.is-flowing .outing-approximate {
  display: inline-block;
  margin-left: 0.4em;
}

.is-flowing .outing-side {
  display: inline-flex;
  vertical-align: middle;
  margin-left: 0.4em;
}

.is-flowing .outing-credit {
  display: block;
}
</style>
