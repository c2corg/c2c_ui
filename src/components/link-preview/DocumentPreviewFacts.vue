<template>
  <p v-if="hasFacts" class="document-preview-facts">
    <activities-icons v-if="document.activities?.length" :activities="document.activities" class="card-icon" />
    <span v-if="hasRating">
      <icon-ratings class="card-icon" />
      <document-rating :document="document" />
    </span>
    <span v-if="elevation">
      <fa-icon icon="sort-amount-up" class="card-icon" />
      {{ elevation }}&nbsp;m
    </span>
    <span v-if="document.height_diff_up">
      <icon-height-diff-up class="card-icon" />
      {{ document.height_diff_up }}&nbsp;m
    </span>
    <span v-if="hutCategory">
      <fa-icon icon="bed" class="card-icon" />
      {{ $gettext(hutCategory, 'custodianship_types') }}
    </span>
    <span v-if="date">
      <fa-icon icon="calendar" class="card-icon" />
      {{ $dateUtils.toLocalizedString(date, 'll') }}
    </span>
    <span v-if="author">
      <fa-icon icon="pen" class="card-icon" />
      {{ author }}
    </span>
  </p>
</template>

<script setup lang="ts">
import { computed } from 'vue';

// imported under another name: the template would resolve <activities> to a prop of the same name
import ActivitiesIcons from '@/components/generics/Activities.vue';
import type { DocumentPreview } from '@/js/document-preview';

/** The facts of a document (activities, rating, elevation...), in its preview: the popup of a link, a card of a text */
const props = defineProps<{ document: DocumentPreview; documentType: string }>();

// a rating of any kind (DocumentRatingValues)
const hasRating = computed(
  () =>
    ['route', 'outing'].includes(props.documentType) &&
    Object.entries(props.document).some(
      ([name, value]) =>
        value &&
        /_(rating|exposition)$/.test(name) &&
        !['condition_rating', 'public_transportation_rating'].includes(name)
    )
);
const elevation = computed(() => props.document.elevation ?? props.document.elevation_max);
// what a hut offers: as its custodianship, but for the shelters, which have none
const hutCategory = computed(() => {
  const category = props.document.hut_category;
  if (!category || category === 'shelter') return null;
  return category === 'wardened' ? 'accessible_when_wardened' : category;
});
// the day of an outing, or of a photo
const date = computed(() => props.document.date_end ?? props.document.date_time);
// the name of an outing's author, the author of a book, or the one of an image, else who uploaded it
const author = computed(() => {
  const value = props.document.author || props.document.creator;
  return typeof value === 'string' ? value : value?.name;
});
const hasFacts = computed(() => {
  const doc = props.document;
  return !!(
    doc.activities?.length ||
    hasRating.value ||
    elevation.value ||
    doc.height_diff_up ||
    hutCategory.value ||
    date.value ||
    author.value
  );
});
</script>
