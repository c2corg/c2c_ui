<template>
  <div>
    <loading-animation v-if="!promise.data && !promise.error" :small="small" />

    <not-found v-else-if="isNotFound || isDeleted" :deleted="isDeleted" />

    <div v-else-if="promise.error" class="notification is-danger">
      {{ promise.error.message }}
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, type PropType } from 'vue';

import LoadingAnimation from './LoadingAnimation.vue';

import NotFound from '@/views/static-views/NotFoundView.vue';

const props = defineProps({
  promise: {
    type: [Object, Promise] as PropType<{
      data?: unknown;
      error?: { message?: string; response?: { status?: number } };
    }>,
    required: true,
  },
  // the small loading animation: a panel, a list with items already
  small: {
    type: Boolean,
    default: false,
  },
});

// not "notFound": <not-found> would resolve to it, not to the component
const isNotFound = computed(() => props.promise?.error?.response?.status === 404);
// a deleted document: the API answers 410 Gone
const isDeleted = computed(() => props.promise?.error?.response?.status === 410);
</script>
