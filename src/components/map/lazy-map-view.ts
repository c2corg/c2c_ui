import { defineAsyncComponent } from 'vue';

// the map of the pages that may show no map at all (C2cMap.vue), loaded when the first one is shown: the map library is about half of the startup
// JS (#4876). Its template ref is null until then. Where the page is the map, or always shows it, import C2cMap.vue instead
// Named, not the 'AsyncComponentWrapper' of Vue: the devtools and the specs (stubs) find it by that name
export const LazyMapView = Object.assign(
  defineAsyncComponent(() => import('@/components/map/C2cMap.vue')),
  { name: 'LazyMapView' }
);
