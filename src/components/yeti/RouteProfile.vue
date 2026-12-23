<template>
  <div>
    <!-- the shared chart (the one of the documents and of /map): it tells the map where the cursor is -->
    <elevation-profile v-if="profileDocument" :key="profileKey" :document="profileDocument" class="route-profile" />
    <div class="is-flex is-justify-content-end is-align-items-center mt-2">
      <info inline v-if="outOfExtent">
        <span v-translate>Some points are out of extent</span>
      </info>
      <button
        class="button is-primary"
        :class="{ 'is-loading': loading }"
        :disabled="loading"
        :title="$gettext('Fill in and correct the elevations of the route with the terrain model')"
        @click="fillElevations"
        v-translate
      >
        Generate elevations
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';

import Info from '@/components/yeti/Info.vue';
import { fixRouteElevations } from '@/components/yeti/route-elevations';
import { routeIsOutOfExtent } from '@/components/yeti/route-extent';
import { useYetixStore } from '@/components/yeti/yetix';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { geometryFromLonLat } from '@/js/geo/projection';
import { toast } from '@/js/toast';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';
import ElevationProfile from '@/views/document/utils/boxes/ElevationProfile.vue';

const Yetix = useYetixStore();
const { $gettext } = useGlobalProperties();

const loading = ref(false);
const outOfExtent = computed(() => routeIsOutOfExtent(Yetix.features, Yetix.areas));

// ElevationProfile.vue reads the geometry of its document once, when it is set up: it is made again for each route (the
// array of the store is replaced, never changed in place)
const profileKey = ref(0);
watch(
  () => Yetix.features,
  () => profileKey.value++
);

// ElevationProfile.vue draws the profile of a document: the route is given as the geometry of one
const profileDocument = computed(() => {
  const lines = Yetix.features;
  if (!lines.length) return null;
  return {
    document_id: 0,
    type: 'r',
    geometry: {
      geom_detail: JSON.stringify(geometryFromLonLat({ type: 'MultiLineString', coordinates: lines })),
      geom: JSON.stringify(geometryFromLonLat({ type: 'Point', coordinates: lines[0][0] })),
    },
  } as unknown as C2cDocument;
});

async function fillElevations() {
  const route = Yetix.features;
  loading.value = true;
  try {
    const { lines, filled } = await fixRouteElevations(route);
    // another route came meanwhile (a file, a drawing): the correction of the former one is dropped
    if (Yetix.features !== route) return;
    Yetix.setFeatures(lines);
    if (filled) toast({ message: $gettext('Elevations filled from the terrain model'), type: 'is-success' });
  } catch (error) {
    console.error('Elevation correction failed:', error);
    toast({ message: $gettext('The terrain model could not be loaded'), type: 'is-warning' });
  } finally {
    loading.value = false;
  }
}
</script>

<style scoped>
/* lower than on the page of a document */
.route-profile :deep(.elevation-profile-chart) {
  height: 200px;
}
</style>
