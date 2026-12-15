<template>
  <span class="link-suggestion-target">
    <icon-document :document-type="letterToDocumentType[document.document_type ?? '']" fixed-width />
    <router-link :to="documentRoute(document.document_type ?? '', document.document_id)">{{ title }}</router-link>
    <span v-if="area" class="tag is-light ml-1">{{ area }}</span>
  </span>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import { documentRoute } from './deleted-documents';
import { mainArea } from './link-suggestions';

import type { SuggestedDocument } from '@/js/apis/c2c/schemas';
import { useGlobalProperties } from '@/js/composables/global-properties';
import constants from '@/js/constants';

// a document of a suggestion: the one to link, or the one linked now
const props = defineProps<{ document: SuggestedDocument }>();

const { $documentUtils } = useGlobalProperties();
const { letterToDocumentType } = constants;

const title = computed(
  () =>
    $documentUtils.getDocumentTitle({
      type: props.document.document_type ?? '',
      title: props.document.title,
      title_prefix: props.document.title_prefix,
    }) || '#' + props.document.document_id
);
const area = computed(() => mainArea(props.document));
</script>
