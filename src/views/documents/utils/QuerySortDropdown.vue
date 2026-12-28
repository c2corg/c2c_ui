<template>
  <dropdown-button>
    <template #button>
      <span class="button is-size-7-mobile">
        <fa-icon :icon="['miscs', 'sort']" />
        <span class="is-hidden-mobile"> &nbsp;{{ $gettext('Sort by') }} </span>
        <span>&nbsp;</span>
        <fa-icon icon="angle-down" aria-hidden="true" />
      </span>
    </template>

    <query-sort-options />
  </dropdown-button>
</template>

<script setup lang="ts">
import QuerySortOptions from './QuerySortOptions.vue';
</script>
