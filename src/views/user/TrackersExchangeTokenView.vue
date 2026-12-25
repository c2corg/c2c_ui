<template>
  <loading-animation class="m-4" :label="$gettext('Please wait. Requesting authorization...')" />
</template>

<script setup lang="ts">
import { watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import trackingService, { type Vendor } from '@/js/apis/tracking-service';
import { useGlobalProperties } from '@/js/composables/global-properties';

const route = useRoute();
const router = useRouter();
const { $user } = useGlobalProperties();

function exchangeToken() {
  trackingService.exchangeToken(route.params.vendor as Vendor, $user.id!, route.query).then(
    () => {
      router.push({ name: 'trackers' });
    },
    (error: { response?: { data?: unknown } }) => {
      // the trackers view shows the error from the query (the route has no error param: a param would be dropped)
      router.push({ name: 'trackers', query: { error: (error?.response?.data as string | undefined) ?? 'unknown' } });
    }
  );
}

// on each route change, as the $route watcher did
watch(() => route.fullPath, exchangeToken, { immediate: true });
</script>
