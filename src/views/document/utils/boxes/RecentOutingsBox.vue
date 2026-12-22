<template>
  <div
    class="box no-print"
    v-if="
      !isDraftView &&
      (showAddOutingButton || outings.length !== 0 || partnerOutings.length !== 0 || otherOutings.length !== 0)
    "
  >
    <div class="title is-2">
      <span v-if="['image', 'article'].includes(documentType)" v-translate>Associated outings</span>
      <span v-else v-translate>Last outings</span>
    </div>

    <search-results :results="outingResults">
      <div v-for="(outing, i) of outings" :key="i">
        <pretty-outing-link :outing="outing" />
      </div>
    </search-results>

    <!-- the partner outings linked to the waypoint, or of the partner routes matching the route: the other sites -->
    <div v-if="otherOutings.length" class="other-sites" data-test="other-sites">
      <p class="other-sites-title has-text-grey">{{ $gettext('Other sites') }}</p>
      <div v-for="outing of shownOutings" :key="outing.id">
        <pretty-partner-outing-link :outing="outing" />
      </div>
      <button
        v-if="otherOutings.length > OTHER_SITES_ROWS"
        type="button"
        class="button is-small is-text"
        :aria-expanded="showAllOutings"
        data-test="other-sites-more"
        @click="showAllOutings = !showAllOutings"
      >
        {{
          showAllOutings
            ? $gettext('Show fewer')
            : $ngettext('Show %{n} more outing', 'Show %{n} more outings', otherOutings.length - OTHER_SITES_ROWS)
        }}
      </button>
    </div>

    <!-- the outings close to a route or a waypoint, of the partner sites and of c2c (not on camptocamp.org yet), but
         those of the other sites above -->
    <div v-if="partnerOutings.length" class="partner-outings" data-test="partner-outings">
      <p class="partner-outings-title has-text-grey">{{ $gettext('nearby, including other sites') }}</p>
      <div v-for="outing of partnerOutings" :key="outing.id">
        <pretty-partner-outing-link :outing="outing" />
      </div>
    </div>

    <!-- the buttons end the box, under the outings close by -->
    <div v-if="(!hideSeeAllResultsButton && outings.length) || showAddOutingButton" class="add-section">
      <router-link
        :to="{ name: 'outings', query: allOutingsQuery }"
        class="button is-primary"
        v-if="!hideSeeAllResultsButton && outings.length"
      >
        <span v-translate>show all</span>&nbsp;<span class="badge">{{ totalOutings }}</span>
      </router-link>
      <add-link v-if="showAddOutingButton" document-type="outing" :query="addOutingQuery" class="button is-primary">
        <span v-translate v-if="outings.length === 0">Add the first outing</span>
      </add-link>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, toRef } from 'vue';

import SearchResults from '@/components/SearchResults.vue';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { useViewMode } from '@/js/composables/view-mode';
import { documentProperty, useDocumentType } from '@/js/properties';
import { completeResults, type SearchResults as Results } from '@/js/search-context';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';
import PrettyPartnerOutingLink from '@/views/portals/metaskirando/PrettyPartnerOutingLink.vue';
import { OTHER_SITES_ROWS, outingIds } from '@/views/portals/metaskirando/other-sites';
import { useClosePartnerOutings } from '@/views/portals/metaskirando/use-close-partner-outings';
import { useOtherSites } from '@/views/portals/metaskirando/use-other-sites';

const props = defineProps({
  ...documentProperty,
  hideSeeAllResultsButton: {
    type: Boolean,
    default: false,
  },
  includeEmptyOutings: {
    type: Boolean,
    default: false,
  },
});

const { $documentUtils, $language, $ngettext } = useGlobalProperties();
const { documentType } = useDocumentType(props);
const { isDraftView } = useViewMode();

// the outings of a document, and for a waypoint the routes of the area: a page of the documents, and their total
type Page = { documents: C2cDocument[]; total: number };
const associations = computed(
  () => props.document.associations as { outings?: C2cDocument[]; recent_outings?: Page; all_routes?: Page }
);

// the other sites: the partner outings linked to a waypoint, or following the partner routes matching a route
const { outings: otherOutings } = useOtherSites(
  toRef(props, 'document'),
  () => $language?.current,
  () => ({
    outings: true,
  })
);
const showAllOutings = ref(false);
const shownOutings = computed(() =>
  showAllOutings.value ? otherOutings.value : otherOutings.value.slice(0, OTHER_SITES_ROWS)
);

// the outings close by, c2c ones included, but those of the lists above
const { outings: partnerOutings } = useClosePartnerOutings(
  toRef(props, 'document'),
  () => $language?.current,
  () =>
    (associations.value.recent_outings?.documents || associations.value.outings || [])
      .map((outing) => outing.document_id)
      .filter((id): id is number => id !== undefined),
  () => outingIds(shownOutings.value)
);

const outings = computed(() => {
  const outings = associations.value.recent_outings?.documents || associations.value.outings || [];

  if (props.includeEmptyOutings) {
    return outings;
  } else {
    return outings.filter((outing) => outing.quality !== 'empty');
  }
});

const totalOutings = computed(() => associations.value.recent_outings?.total || outings.value.length);

const addOutingQuery = computed(() => {
  const query: Record<string, string | number | undefined> = {};

  if (documentType.value === 'waypoint') {
    const bbox = $documentUtils.getDocumentsBbox(associations.value.all_routes!.documents);
    query.initial_bbox = bbox?.join(',');
  } else if (documentType.value === 'route') {
    query[props.document.type!] = props.document.document_id;
  }

  return query;
});

const allOutingsQuery = computed(() => {
  const query: Record<string, number | undefined> = {};
  query[props.document.type!] = props.document.document_id;
  return query;
});

// what the page of an outing opened from the box goes through: the outings of the box, then for a route or a waypoint
// the older ones. The API sorts the outings of a same day otherwise in a search: it is read from its start, the outings
// already in the box are skipped
const outingResults = computed<Results>(() => {
  const page = associations.value.recent_outings;
  if (!page || !['route', 'waypoint'].includes(documentType.value)) {
    // the API has no search of the outings associated to the other documents
    return completeResults('outing', outings.value, null);
  }
  const query = props.includeEmptyOutings ? allOutingsQuery.value : { ...allOutingsQuery.value, qa: 'draft,great' };
  const isComplete = page.documents.length >= page.total;
  return {
    documentType: 'outing',
    documents: outings.value,
    query,
    start: 0,
    end: isComplete ? page.total : 0,
    total: page.total,
  };
});

const showAddOutingButton = computed(() => {
  // if the document is a route, we can add an outing directly linked to the route
  if (documentType.value === 'route') {
    return true;
  }

  // if the document is a waypoint, and if it has associated route, then the outing form
  // will propose routes in the extent of the waypoint (see initial_bbox query above)
  if (documentType.value === 'waypoint' && associations.value.all_routes!.total !== 0) {
    return true;
  }

  return false;
});
</script>

<style scoped>
.add-section {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: 0.5rem 1rem;
  margin-top: 1.5rem;
}

.partner-outings,
.other-sites {
  margin-top: 1.5rem;
}

.partner-outings-title,
.other-sites-title {
  font-size: 0.875rem;
  margin-bottom: 0.25rem;
}

.other-sites .button {
  margin-top: 0.5rem;
}

.badge {
  color: var(--c2c-primary-text);
  background-color: var(--app-surface);
  border-radius: 1em;
  padding: 0 0.35em;
}
</style>
