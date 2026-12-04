<template>
  <!-- a new div on each page (useAdPage) -->
  <div
    id="camptocamp_htad"
    :key="page"
    class="ams-ad is-flex is-justify-content-center is-clipped"
    :class="{ 'is-empty': empty }"
  />
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';

import { loadAdScript, useAdPage, watchAdSlot } from '@/js/ad-script';

const DIV_ID = 'camptocamp_htad';

const page = useAdPage();

// the width of the ad is left from the start, so that the buttons of the navigation bar do not move when it comes; it
// is given back to them when the slot gets no ad, or when the ad script does not load (blocked): an empty slot left
// them so little room that they wrapped on three lines, higher than the bar
const empty = ref(false);

let stopWatching: (() => void) | undefined;

const watchSlot = () => {
  stopWatching?.();
  stopWatching = watchAdSlot(DIV_ID, (filled) => {
    empty.value = !filled;
  });
};

// each page has its own slot (a new div): its width is left again, until the ad script says it has no ad either, or
// says nothing in time
watch(page, () => {
  empty.value = false;
  watchSlot();
});

// the ad script displays its slots as soon as it runs, and Google Publisher Tag gives up on a slot whose div is not
// in the page yet: it is only asked for once this div is mounted (it is then added after the page has loaded)
onMounted(() => {
  watchSlot();
  loadAdScript();
});

onBeforeUnmount(() => stopWatching?.());
</script>

<style lang="css" scoped>
/* the width of its ad (728px), whatever the ad script puts in it */
#camptocamp_htad {
  flex: none;
  width: 728px;
  transition: width 0.3s ease;

  /* no ad: the buttons of the navigation bar take its room smoothly */
  &.is-empty {
    width: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  #camptocamp_htad {
    transition: none;
  }
}
</style>
