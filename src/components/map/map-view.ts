import { defineAsyncComponent } from 'vue';

// the map of the pages (C2cMap.vue), loaded when the first one is shown: the map library is about half of the startup
// JS (#4876). Its template ref is null until then. Where the map is always shown, import C2cMap.vue instead.
// Named, not the 'AsyncComponentWrapper' of Vue: the devtools and the specs (stubs) find it by that name
export const MapView = Object.assign(
  defineAsyncComponent(() => import('@/components/map/C2cMap.vue')),
  { name: 'MapView' }
);
