import { defineAsyncComponent } from 'vue';

// the map where it is one part of a page (C2cMap.vue), loaded when it is mounted: the map library is about half of the
// startup JS (#4876), and the page renders without waiting for it. Its template ref is null until then. Where the page
// has nothing to show without the map, import C2cMap.vue instead (README.md)
// Named, not the 'AsyncComponentWrapper' of Vue: the devtools and the specs (stubs) find it by that name
export const LazyMapView = Object.assign(
  defineAsyncComponent(() => import('@/components/map/C2cMap.vue')),
  { name: 'LazyMapView' }
);
