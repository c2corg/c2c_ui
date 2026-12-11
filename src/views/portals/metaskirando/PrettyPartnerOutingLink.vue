<template>
  <!-- the line of a c2c outing in the boxes of the documents (PrettyOutingLink), the site of the outing at the end -->
  <component
    :is="isC2c ? 'router-link' : isPartner ? 'a' : 'span'"
    v-bind="linkProps"
    class="pretty-partner-outing-link has-hover-background"
    data-test="partner-outing"
  >
    <span class="has-text-normal">
      {{ outing.date }}
      &hairsp;&bull;&hairsp;
    </span>
    <span>{{ outing.title }}</span>
    <span v-if="roleLabel" class="role-tag tag is-light" data-test="role">{{ roleLabel }}</span>
    <span class="has-text-normal">
      <activities :activities="outing.activities" class="is-size-4 has-text-secondary icon-activities" />
      <!-- the licence of the sources asks for the author and the site on every line -->
      <template v-if="outing.author?.name">
        &hairsp;&bull;&hairsp;
        {{ outing.author.name }}
      </template>
      &hairsp;&bull;&hairsp;
      <source-badge :source="outing.source" :title="outing.credit.site" :site-name="outing.credit.site" />
      <!-- the arrow of the rows of /metaskirando (PartnerOutingRow): the page is on another site -->
      <fa-icon v-if="isPartner" icon="external-link-alt" class="external-icon" data-test="external" />
    </span>
  </component>
</template>

<script setup lang="ts">
import { computed, type PropType } from 'vue';

import SourceBadge from './SourceBadge.vue';

import type { PartnerOuting } from '@/js/apis/partner-outings-service';
import { useGlobalProperties } from '@/js/composables/global-properties';

const props = defineProps({
  outing: {
    type: Object as PropType<PartnerOuting>,
    required: true,
  },
  // the part the waypoint of the page plays in the outing ('summit', 'start'...), if known
  role: {
    type: String as PropType<string | null>,
    default: null,
  },
});

const { $gettext } = useGlobalProperties();

const roleLabel = computed(() => {
  switch (props.role) {
    case 'summit':
      return $gettext('summit', 'partner outing role');
    case 'start':
      return $gettext('start', 'partner outing role');
    case 'end':
      return $gettext('end', 'partner outing role');
    case 'hut':
      return $gettext('hut', 'partner outing role');
    default:
      return null;
  }
});

// an outing of c2c opens in the site; one of another site opens its page there in a new tab
const isC2c = computed(() => props.outing.source === 'c2c' && props.outing.document_id !== undefined);
const isPartner = computed(() => !isC2c.value && !!props.outing.url);

const linkProps = computed(() => {
  if (isC2c.value) {
    return { to: { name: 'outing', params: { id: props.outing.document_id } } };
  }
  if (isPartner.value) {
    return {
      href: props.outing.url,
      target: '_blank',
      rel: 'noopener external',
      title: $gettext('Open on {site}').replace('{site}', props.outing.credit.site),
    };
  }
  return {};
});
</script>

<style scoped>
.pretty-partner-outing-link {
  display: block;
  line-height: 1.4rem;
}

/* as small as the markers of a c2c outing line */
.pretty-partner-outing-link :deep(.source-badge) {
  height: 1.4em;
  padding: 0 0.5em;
  font-size: 0.7rem;
  vertical-align: text-bottom;
}

.role-tag {
  height: 1.4em;
  margin-left: 0.5em;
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
