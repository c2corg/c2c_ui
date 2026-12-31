<template>
  <swiper-container
    slides-per-view="auto"
    space-between="15"
    class="swiper"
    @wheel="onWheel"
    @swiperupdate="keepWheelPosition"
    @swipersliderfirstmove="wheelPosition = null"
  >
    <swiper-slide
      v-for="(image, index) of images"
      :key="image.document_id"
      :style="{ height: SLIDE_HEIGHT + 'px', width: slideWidth(image) }"
    >
      <thumbnail
        :img="image"
        size="MI"
        :alt="image.locales[0].title"
        :title="image.locales[0].title"
        @click="$imageViewer.show(image)"
        :loading="priority && index < ($screen.isMobile ? 2 : 4) ? 'eager' : 'lazy'"
        :fetchpriority="priority && index === 0 ? 'high' : undefined"
      />
    </swiper-slide>
  </swiper-container>
</template>

<script setup lang="ts">
import type Swiper from 'swiper';
import { watch, type PropType } from 'vue';

import { useGlobalProperties } from '@/js/composables/global-properties';
import '@/js/swiper-element';
import { wheelPixels } from '@/js/wheel';

type GalleryImage = {
  document_id: number;
  filename?: string;
  locales: { title?: string | null }[];
  width?: number | null;
  height?: number | null;
};

const SLIDE_HEIGHT = 200;

// the width of an image at the height of the slides, when the API gives its size: the slide keeps it while the image
// loads, instead of growing from nothing and pushing the next ones (#4883)
function slideWidth(image: GalleryImage) {
  return image.width && image.height ? `${Math.round((SLIDE_HEIGHT * image.width) / image.height)}px` : undefined;
}

const props = defineProps({
  images: {
    type: Array as PropType<GalleryImage[]>,
    required: true,
  },
  // the gallery is at the top of the page (outings): its first images are seen as soon as the page shows, and one of
  // them is its largest contentful paint, while lazy images wait for the layout, after the scripts. The slides the
  // screen shows at once load right away (2 on a phone, 4 on a wider screen; the widest image, often not the first,
  // is the largest), the first one with a high priority
  priority: {
    type: Boolean,
    default: false,
  },
});

const { $imageViewer } = useGlobalProperties();

type SwiperContainer = HTMLElement & { swiper?: Swiper };

// where the wheel left the list, between two slides, until a drag takes it over
let wheelPosition: number | null = null;

function moveList(swiper: Swiper, position: number) {
  swiper.setTransition(0);
  swiper.setTranslate(Math.min(Math.max(position, swiper.maxTranslate()), swiper.minTranslate()));
  swiper.updateActiveIndex();
  swiper.updateSlidesClasses();
}

// Swiper updates when a lazy image loads, and then moves the list back to the start of a slide
function keepWheelPosition(event: Event) {
  const { swiper } = event.currentTarget as SwiperContainer;
  if (swiper && wheelPosition !== null) {
    moveList(swiper, wheelPosition);
  }
}

// a horizontal scroll (trackpad, tilt wheel, shift + wheel) moves the list, which Swiper only does on a drag. The
// vertical one stays the page's, and so does the horizontal one when the list can't move further that way
function onWheel(event: WheelEvent) {
  const { swiper } = event.currentTarget as SwiperContainer;
  const { x, y } = wheelPixels(event);
  if (!swiper || event.ctrlKey || Math.abs(x) <= Math.abs(y)) {
    return;
  }
  // the translations go from 0 (the start) down to a negative one (the end)
  const from = swiper.getTranslate();
  const to = Math.min(Math.max(from - x, swiper.maxTranslate()), swiper.minTranslate());
  if (swiper.isLocked || to === from) {
    return;
  }
  event.preventDefault();
  wheelPosition = to;
  moveList(swiper, to);
}

// deep 1: also when images are added to the array (uploads), as Vue 2 array watchers did
watch(
  () => props.images,
  () => props.images.forEach($imageViewer.push),
  { deep: 1, immediate: true }
);
</script>

<style scoped>
/* the width of its box, also as a flex item (card rows): its minimum width would otherwise be the width of all the */
/* slides, which have the width of their image since the API gives the image sizes, and it would overflow the card */
swiper-container {
  width: 100%;
  min-width: 0;
}

swiper-slide {
  height: 200px;
  width: auto;
  cursor: pointer;

  picture :deep(img) {
    height: 200px;
  }
}
</style>
