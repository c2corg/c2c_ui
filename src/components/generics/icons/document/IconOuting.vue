<template>
  <fa-layers :fixed-width="fixedWidth">
    <svg class="svg-inline--fa" data-icon="outing" viewBox="0 0 576 512" role="img" aria-hidden="true">
      <!-- the gap between the sun and the cloud is cut out of the sun, not painted: it suits any background -->
      <mask :id="maskId" maskUnits="userSpaceOnUse" x="-288" y="-256" width="1152" height="1024">
        <rect x="-288" y="-256" width="1152" height="1024" fill="white" />
        <path :d="cloud" :transform="cloudTransform(13 / 16)" fill="black" />
      </mask>
      <g :mask="`url(#${maskId})`">
        <g class="sun fa-spin">
          <path :d="sun" transform="translate(224 192) scale(0.75) translate(-288 -256)" fill="currentColor" />
        </g>
      </g>
      <path :d="cloud" :transform="cloudTransform(11 / 16)" fill="currentColor" />
    </svg>
  </fa-layers>
</template>

<script setup lang="ts">
import { faCloud, faSun } from '@fortawesome/free-solid-svg-icons';
import { useId } from 'vue';

defineProps({
  fixedWidth: {
    type: Boolean,
    default: false,
  },
});

// several of these icons in a page: each needs its own mask
const maskId = `outing-${useId()}`;

const sun = faSun.icon[4] as string;
const cloud = faCloud.icon[4] as string;

// both clouds, the drawn one and the larger one of the gap, are flipped around the same center
const cloudTransform = (scale: number) => `translate(256 352) scale(${-scale} ${scale}) translate(-288 -256)`;
</script>

<style scoped>
.sun {
  animation-duration: 30s;

  /* the center of the sun, in the units of the viewBox */
  transform-origin: 224px 192px;
}
</style>
