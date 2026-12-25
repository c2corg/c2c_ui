<template>
  <div class="box">
    <h4 class="title is-3">
      <router-link to="images">
        <icon-image />
        {{ $filters.uppercaseFirstLetter($gettext('images')) }}
      </router-link>
    </h4>
    <div class="images-container">
      <loading-notification :promise="imagesPromise" small />
      <gallery v-if="images" :images="images" />
    </div>
    <hr />
    <h6 class="title is-6 has-text-centered">
      <router-link to="images">
        <span v-translate>See more</span>
      </router-link>
    </h6>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';

import { pickGalleryImages } from './pick-gallery-images';

import Gallery from '@/components/gallery/Gallery.vue';
import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';

// the images come from the API: they have their ids
type GalleryImages = InstanceType<typeof Gallery>['$props']['images'];

const GALLERY_SIZE = 10;

// more images than shown, so that the gallery can skip images of the same upload (see pickGalleryImages)
const imagesPromise = ref(
  (c2c.image as DocumentService).getAll({
    limit: 60,
    // without the images of the user profiles
    home: true,
  })
);

const images = computed(() => {
  const documents = imagesPromise.value.data?.documents as GalleryImages | undefined;
  return documents && pickGalleryImages(documents, GALLERY_SIZE);
});
</script>

<style scoped>
.images-container {
  min-height: 200px;
}

h4 > a,
h6 > a {
  color: var(--c2c-color-text) !important;
}

h4 > a:hover,
h6 > a:hover {
  color: var(--c2c-link-text) !important;
}
</style>
