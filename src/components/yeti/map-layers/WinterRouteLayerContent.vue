<template>
  <div>
    <div v-if="winterRoutes.length">
      <div v-for="winterRoute in winterRoutes" :key="String(winterRoute.properties.id)" class="pb-2">
        <p class="features-title">
          <span class="features-title-content">{{ winterRoute.properties.title }}</span>
        </p>
        <p class="is-size-7">
          <fa-icon icon="arrow-right" :transform="{ rotate: -45 }" />
          &plus;{{ winterRoute.properties.deniv_plus }}m
          <fa-icon icon="arrow-right" :transform="{ rotate: 45 }" class="pl-4" />
          &minus;{{ winterRoute.properties.deniv_minus }}m
          <fa-icon icon="route" class="pl-4" />
          {{ winterRoute.properties.length }}m
        </p>
      </div>
      <div class="mt-2">
        <button class="button is-primary" @click="addToRoute(winterRoutes)">
          <fa-icon icon="route" class="mr-1" />
          <span v-translate>Add to my outing</span>
        </button>
      </div>
    </div>
    <div v-else>
      <p v-translate>Select one or more winter routes on the map</p>
    </div>
    <toast ref="toastLayer">
      <template #title>
        <span v-translate>Winter routes</span>
      </template>
      <span>
        {{ $ngettext('%{n} route added to your outing', '%{n} routes added to your outing', winterRoutes.length) }}
      </span>
    </toast>
  </div>
</template>

<script setup lang="ts">
import { computed, useTemplateRef } from 'vue';

import Toast from '@/components/yeti/Toast.vue';
import { useYetixStore } from '@/components/yeti/yetix';
import yetixEvents from '@/components/yeti/yetix-events';
import type { WinterRoute } from '@/components/yeti/yetix-types';
import { useGlobalProperties } from '@/js/composables/global-properties';

const Yetix = useYetixStore();

const { $gettext, $language } = useGlobalProperties();

const toastLayer = useTemplateRef<{ toast(options?: object): void }>('toastLayer');

const winterRoutes = computed(() => {
  return Yetix.winterRoutes.map((winterRoute): WinterRoute => {
    const { start, stop } = winterRoute.properties as { start?: string; stop?: string };
    let routeTitle = $gettext('From %{start} to %{end}', { start: start ?? '', end: stop ?? '' });

    // swiss route dont have start/stop, but name (based on lang)
    if (!start || !stop) {
      routeTitle = (winterRoute.properties[`name_${$language.current}`] ?? winterRoute.properties.name) as string;
    }

    return { ...winterRoute, properties: { ...winterRoute.properties, title: routeTitle } };
  });
});

function addToRoute(winterRoutes: WinterRoute[]) {
  winterRoutes.forEach((winterRoute) => {
    yetixEvents.emit('addFeature', winterRoute);
  });
  if (winterRoutes.length === 1) {
    let winterRoute = winterRoutes[0];
    Yetix.setFeaturesTitle(winterRoute.properties.title as string);
  }
  Yetix.setWinterRoutes([]);
  Yetix.setActiveTab(2);
  Yetix.setShowWinterRoute(false);

  toastLayer.value!.toast({ duration: 2000 });
}
</script>
