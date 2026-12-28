<template>
  <!-- the title of a list, which leads to the lists of the other types, with the same search -->
  <dropdown-button ref="menu">
    <template #button>
      <slot :title="titleOf(documentType)" />
    </template>
    <router-link
      v-for="type of DOCUMENT_TYPES"
      :key="type"
      class="dropdown-item is-size-6"
      :class="{ 'is-active': type === documentType }"
      :to="{ name: type + 's', query }"
      @click="menu!.isActive = false"
    >
      <icon-document :document-type="type" />
      <span>&nbsp;{{ titleOf(type) }}</span>
    </router-link>
  </dropdown-button>
</template>

<script setup lang="ts">
import { computed, useTemplateRef } from 'vue';
import { useRoute } from 'vue-router';

import { useGlobalProperties } from '@/js/composables/global-properties';
import { uppercaseFirstLetter } from '@/js/vue-plugins/filters';

const DOCUMENT_TYPES = ['route', 'waypoint', 'outing', 'image', 'book', 'area'];

const route = useRoute();
const { $gettext } = useGlobalProperties();
const menu = useTemplateRef<{ isActive: boolean }>('menu');

const documentType = computed(() => String(route.name).slice(0, -1));
const titleOf = (type: string) => uppercaseFirstLetter($gettext(type + 's'));

const query = computed(() => {
  const result = { ...route.query };
  delete result.offset;
  delete result.sort;
  return result;
});
</script>
