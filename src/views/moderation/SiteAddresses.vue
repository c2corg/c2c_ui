<template>
  <div>
    <p class="mb-4" v-translate>
      The collaborative documents that link other documents of the site by their full address
      (https://www.camptocamp.org/…). Written [[routes/123|label]], such a link opens in the site, in the language of
      the reader, and follows the renamed documents. Rewrite gives each document a new version in your name; a text
      where the address cannot be rewritten safely (in a code block…) is left as it is, to edit by hand.
    </p>

    <div v-if="page.error" class="notification is-danger" v-translate>The documents could not be loaded.</div>
    <p v-else-if="!page.loading && documents.length === 0" class="has-text-grey" v-translate>No document.</p>
    <p v-else-if="!page.loading || documents.length" class="has-text-grey is-size-7 mb-2">
      {{ $gettext('Found:') }} {{ total }}
    </p>

    <div v-for="doc of documents" :key="doc.document_id" class="box site-address">
      <div class="is-flex is-justify-content-space-between is-align-items-start">
        <div class="site-address-body">
          <p>
            <icon-document :document-type="letterToDocumentType[doc.document_type]" fixed-width />
            <router-link :to="documentRoute(doc.document_type, doc.document_id)">{{ titleOf(doc) }}</router-link>
          </p>
          <ul v-if="doc.rewrites.length" class="mt-1 is-size-7 rewrites">
            <li v-for="(change, index) of doc.rewrites" :key="index">
              <span class="tag is-light mr-1">{{ change.lang }}</span>
              <code class="address">{{ change.address }}</code>
              <span class="has-text-grey mx-1">→</span>
              <code>[[{{ change.link }}|…]]</code>
            </li>
          </ul>
          <div v-if="doc.manual?.length" class="mt-1 is-size-7 manual">
            <p class="has-text-warning-dark">{{ $gettext('Cannot rewrite automatically:') }}</p>
            <ul class="manual-addresses">
              <li v-for="(left, index) of doc.manual" :key="index">
                <router-link :to="editRoute(doc, left.lang)" class="tag is-light mr-1" :title="$gettext('Edit')">{{
                  left.lang
                }}</router-link>
                <code class="address">{{ left.address }}</code>
                <span class="has-text-grey ml-1 reason">{{ reasonLabel(left.reason) }}</span>
              </li>
            </ul>
          </div>
          <template v-else>
            <p v-if="!doc.rewrites.length" class="mt-1 is-size-7 has-text-grey cannot-rewrite">
              {{ $gettext('Cannot rewrite automatically.') }}
            </p>
            <p v-if="doc.unsafe.length" class="mt-1 is-size-7 has-text-warning-dark unsafe">
              {{ $gettext('To edit by hand, in:') }}
              <span v-for="lang of doc.unsafe" :key="lang" class="tag is-warning is-light ml-1">{{ lang }}</span>
            </p>
          </template>
          <p v-if="done.get(doc.document_id)" class="mt-1 is-size-7 has-text-success-dark rewritten">
            {{ $gettext('Rewritten:') }} {{ done.get(doc.document_id) }}
          </p>
        </div>

        <div class="buttons is-flex-shrink-0 ml-3">
          <button
            v-if="doc.rewrites.length"
            type="button"
            class="button is-primary is-small rewrite"
            :class="{ 'is-loading': busy === doc.document_id }"
            :disabled="busy !== null"
            @click="rewrite(doc)"
          >
            <span v-translate>Rewrite</span>
          </button>
        </div>
      </div>
    </div>

    <div v-if="actionError" class="notification is-danger" v-translate>The document could not be rewritten.</div>

    <div class="has-text-centered mt-4">
      <button
        v-if="documents.length < total"
        type="button"
        class="button"
        :class="{ 'is-loading': page.loading }"
        data-scroll-top-avoid
        @click="loadMore"
        v-translate
      >
        More
      </button>
      <span v-else-if="page.loading" class="button is-loading is-white" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref, shallowRef } from 'vue';
import type { RouteLocationRaw } from 'vue-router';

import { documentRoute, documentTitle, type ListedDocument } from './deleted-documents';

import type { ApiData } from '@/js/apis/BaseApi';
import c2c from '@/js/apis/c2c';
import type { SiteAddressesDocument } from '@/js/apis/c2c/schemas';
import { useGlobalProperties } from '@/js/composables/global-properties';
import constants from '@/js/constants';

const PAGE_SIZE = 30;

const { $documentUtils, $gettext } = useGlobalProperties();
const { letterToDocumentType } = constants;

const titleOf = (doc: ListedDocument) => documentTitle($documentUtils, doc);

/** The edit page of a document in a lang: where an address left as it is gets fixed */
function editRoute(doc: SiteAddressesDocument, lang: string): RouteLocationRaw {
  return { name: `${letterToDocumentType[doc.document_type]}-edit`, params: { id: doc.document_id, lang } };
}

/** Why the API left an address as it is */
function reasonLabel(reason: string): string {
  switch (reason) {
    case 'missing':
      return $gettext('the document does not exist any more');
    case 'unsafe':
      return $gettext('the text cannot be rewritten safely here (in code…)');
    default:
      return $gettext('address not understood (written oddly, or another page of the site)');
  }
}

const documents = ref<SiteAddressesDocument[]>([]);
const total = ref(0);
// the query the list shows: an answer to an earlier one is dropped
let generation = 0;
const page = shallowRef<ApiData>(load(0));

// the document being rewritten, and how many links each rewritten document got
const busy = ref<number | null>(null);
const actionError = ref(false);
const done = reactive(new Map<number, number>());

function load(offset: number): ApiData {
  const asked = generation;
  return c2c.moderator.getSiteAddresses(offset, PAGE_SIZE).then((response) => {
    if (asked !== generation) {
      return;
    }
    const known = new Set(documents.value.map((doc) => doc.document_id));
    documents.value.push(...response.data.documents.filter((doc) => !known.has(doc.document_id)));
    total.value = response.data.total;
  });
}

function loadMore() {
  page.value = load(documents.value.length);
}

function rewrite(doc: SiteAddressesDocument) {
  busy.value = doc.document_id;
  actionError.value = false;
  c2c.moderator.rewriteSiteAddresses(doc.document_id).then(
    (response) => {
      busy.value = null;
      done.set(doc.document_id, response.data.rewritten);
      // what is left: the texts and the addresses to edit by hand; nothing left to rewrite
      doc.rewrites = [];
      doc.unsafe = response.data.unsafe;
      if (!doc.unsafe.length && !doc.manual?.length) {
        documents.value = documents.value.filter((other) => other !== doc);
        total.value = Math.max(0, total.value - 1);
      }
    },
    () => {
      busy.value = null;
      actionError.value = true;
    }
  );
}
</script>

<style scoped>
.site-address-body {
  min-width: 0;
}

.rewrites,
.manual-addresses {
  list-style: none;
}

.address {
  overflow-wrap: anywhere;
}
</style>
