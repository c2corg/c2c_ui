<template>
  <!-- the preview of the document of a link (link-preview.ts): a link too, for the mouse only: the keyboard and the
       screen readers have the one of the text -->
  <transition name="link-preview">
    <router-link
      v-if="shown"
      ref="popup"
      :to="shown.link.path"
      class="link-preview no-print"
      :class="{ 'is-above': place.above }"
      :style="place.style"
      tabindex="-1"
      aria-hidden="true"
      @pointerenter="keepLinkPreview"
      @pointerleave="leaveLinkPreview"
      @click="closeLinkPreview"
    >
      <div v-if="!document" class="link-preview-text">
        <span v-for="line of 4" :key="line" class="link-preview-skeleton" />
      </div>

      <template v-else>
        <div class="link-preview-text" :lang="document.locales?.[0]?.lang">
          <!-- an image may have no title -->
          <p v-if="title" class="link-preview-title">{{ title }}</p>
          <p class="link-preview-kind">
            <icon-waypoint-type v-if="documentType === 'waypoint'" :waypoint-type="document.waypoint_type" />
            <icon-document v-else :document-type="documentType" />
            {{ kind }}
          </p>

          <p v-if="hasFacts" class="link-preview-facts">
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

          <p v-if="summary" class="link-preview-summary">{{ summary }}</p>
        </div>

        <!-- MI only, also where the screen would take BI: ten times heavier, for little at this size.
             A photo fills its band; an image, and the cover of a book, are shown whole -->
        <div
          v-if="document.image && brokenImage !== document.image.document_id"
          :key="document.image.document_id"
          class="link-preview-photo"
          :class="{
            'is-cover': documentType === 'book',
            'is-image': documentType === 'image',
            'is-loading': loadedImage !== document.image.document_id,
          }"
        >
          <!-- a photo is coming -->
          <fa-icon v-if="loadedImage !== document.image.document_id" icon="image" class="link-preview-photo-icon" />
          <thumbnail
            :img="document.image"
            size="MI"
            alt=""
            @load="loadedImage = document.image.document_id"
            @error="onImageError"
          />
        </div>
      </template>
    </router-link>
  </transition>
</template>

<script setup lang="ts">
import {
  type ComponentPublicInstance,
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  useTemplateRef,
  watch,
} from 'vue';
import { useRoute } from 'vue-router';

// imported under another name: the template would resolve <activities> to a prop of the same name
import ActivitiesIcons from '@/components/generics/Activities.vue';
import { useGlobalProperties } from '@/js/composables/global-properties';
import {
  closeLinkPreview,
  keepLinkPreview,
  leaveLinkPreview,
  linkPreview as shown,
  placeLinkPreview,
} from '@/js/link-preview';

defineOptions({ name: 'LinkPreview' });

const { $documentUtils, $filters, $gettext } = useGlobalProperties();
const route = useRoute();

const document = computed(() => shown.value?.document ?? null);
const documentType = computed(() => shown.value?.link.documentType ?? '');

const title = computed(() => $documentUtils.getDocumentTitle(document.value!));
const kind = computed(() => {
  const doc = document.value!;
  const texts = {
    route: () => [$gettext('route'), $documentUtils.getSortedAreaList(doc)],
    outing: () => [$gettext('outing'), $documentUtils.getSortedAreaList(doc)],
    waypoint: () => [$gettext(doc.waypoint_type ?? '', 'waypoint_types'), $documentUtils.getSortedAreaList(doc)],
    article: () => [
      $gettext('article'),
      doc.categories?.map((category) => $gettext(category, 'article_categories')).join(', '),
    ],
    image: () => [$gettext('image'), $documentUtils.getSortedAreaList(doc)],
    book: () => [$gettext('book'), doc.book_types?.map((type) => $gettext(type, 'book_types')).join(', ')],
  }[documentType.value]!();
  return $filters.uppercaseFirstLetter(texts.filter(Boolean).join(' · '));
});

// a rating of any kind (DocumentRatingValues)
const hasRating = computed(
  () =>
    ['route', 'outing'].includes(documentType.value) &&
    Object.entries(document.value!).some(
      ([name, value]) =>
        value &&
        /_(rating|exposition)$/.test(name) &&
        !['condition_rating', 'public_transportation_rating'].includes(name)
    )
);
const elevation = computed(() => document.value!.elevation ?? document.value!.elevation_max);
// what a hut offers: as its custodianship, but for the shelters, which have none
const hutCategory = computed(() => {
  const category = document.value!.hut_category;
  if (!category || category === 'shelter') return null;
  return category === 'wardened' ? 'accessible_when_wardened' : category;
});
// the day of an outing, or of a photo
const date = computed(() => document.value!.date_end ?? document.value!.date_time);
// the name of an outing's author, the author of a book, or the one of an image, else who uploaded it
const author = computed(() => {
  const value = document.value!.author || document.value!.creator;
  return typeof value === 'string' ? value : value?.name;
});
const hasFacts = computed(() => {
  const doc = document.value!;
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
const summary = computed(() => {
  const text = document.value!.locales?.[0]?.summary;
  return typeof text === 'string' ? $filters.stripMarkdown(text).trim() : '';
});

// the image shown, once loaded
const loadedImage = ref<number>();
// an image that cannot be shown leaves no empty band
const brokenImage = ref<number>();
function onImageError(event: Event) {
  // the thumbnail tries its basic image after its AVIF one
  if (!/\.avif$/.test((event.target as HTMLImageElement).currentSrc)) {
    brokenImage.value = document.value?.image?.document_id;
  }
}

const popup = useTemplateRef<ComponentPublicInstance>('popup');
// the height of the tallest popup (.link-preview-text and .link-preview-photo): the room kept while its document loads,
// for it not to change side then
const maxHeight = () => (documentType.value === 'image' ? 512 : 422);
const place = reactive<{ above: boolean; style: Record<string, string> }>({ above: false, style: {} });

function updatePlace({ keepSide = false } = {}) {
  const element = popup.value?.$el as HTMLElement | undefined;
  if (!shown.value || !element) {
    return;
  }
  const { anchor, line } = shown.value.link;
  if (!anchor.isConnected) {
    closeLinkPreview();
    return;
  }
  const { above, ...position } = placeLinkPreview(
    anchor.getClientRects()[line] ?? anchor.getBoundingClientRect(),
    { width: element.offsetWidth, height: document.value ? element.offsetHeight : maxHeight() },
    { width: window.document.documentElement.clientWidth, height: window.innerHeight },
    keepSide && place.above
  );
  place.above = above;
  place.style = Object.fromEntries(Object.entries(position).map(([side, value]) => [side, `${value}px`]));
}

// placed with its height, before it is painted
watch(
  [shown, brokenImage],
  ([now], [before]) => void nextTick(() => updatePlace({ keepSide: !!now && now.link === before?.link })),
  { immediate: true }
);
// the image may load the next time
watch(
  () => shown.value?.link,
  () => (brokenImage.value = loadedImage.value = undefined)
);

const onMove = () => updatePlace();

// another page, without a click on the link (the back button...)
watch(() => route.fullPath, closeLinkPreview);

onMounted(() => {
  // with capture: the scroll of a window over the page too
  window.addEventListener('scroll', onMove, { capture: true, passive: true });
  window.addEventListener('resize', onMove);
});
onBeforeUnmount(() => {
  window.removeEventListener('scroll', onMove, { capture: true });
  window.removeEventListener('resize', onMove);
});
</script>

<style scoped>
.link-preview {
  position: fixed;
  /* over the windows, whose texts have links too */
  z-index: 1001;
  display: block;
  width: min(360px, 100vw - 16px);
  border: 1px solid var(--app-border);
  border-radius: var(--c2c-radius);
  background: var(--app-surface);
  box-shadow: 0 6px 24px rgb(0 0 0 / 22%);
  color: var(--c2c-text);
  text-align: left;

  /* the space between the link and the popup (LINK_GAP), which the mouse crosses without closing it */
  &::before {
    position: absolute;
    right: 0;
    bottom: 100%;
    left: 0;
    height: 9px;
    content: '';
  }

  &.is-above::before {
    top: 100%;
    bottom: auto;
  }
}

/* the height of a popup is limited (maxHeight) */
.link-preview-text {
  overflow: hidden;
  max-height: 270px;
  padding: 0.75rem 1rem;
}

.link-preview-title {
  display: -webkit-box;
  overflow: hidden;
  color: var(--c2c-grey-darker);
  font-size: 1.15rem;
  font-weight: 700;
  line-height: 1.3;
  overflow-wrap: break-word;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;

  .link-preview:hover & {
    text-decoration: underline;
  }
}

.link-preview-kind {
  overflow: hidden;
  margin-top: 0.15rem;
  color: var(--app-text-muted);
  font-size: 0.93rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.link-preview-facts {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem 1rem;
  margin-top: 0.6rem;
  padding-top: 0.6rem;
  border-top: 1px solid var(--app-border);

  /* the icons, as on the cards */
  :deep(.card-icon) {
    color: var(--c2c-secondary);
  }
}

.link-preview-summary {
  display: -webkit-box;
  overflow: hidden;
  margin-top: 0.6rem;
  padding-top: 0.6rem;
  border-top: 1px solid var(--app-border);
  line-height: 1.45;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  line-clamp: 3;
}

.link-preview-photo {
  position: relative;
  overflow: hidden;
  height: 150px;
  border-radius: 0 0 3px 3px;
  background: var(--c2c-grey-lightest);

  :deep(img) {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    transition: opacity 0.2s;
  }

  &.is-loading :deep(img) {
    opacity: 0;
  }

  &.is-cover {
    padding: 0.6rem;
  }

  &.is-image {
    height: 240px;
  }

  &.is-cover,
  &.is-image {
    :deep(img) {
      object-fit: contain;
    }
  }
}

.link-preview-photo-icon {
  position: absolute;
  inset: 0;
  margin: auto;
  color: var(--c2c-grey);
  font-size: 2.5rem;
  opacity: 0.5;

  /* not for a photo already there, or about to be */
  animation: link-preview-photo-icon 0.2s 0.1s both;
}

@keyframes link-preview-photo-icon {
  from {
    opacity: 0;
  }
}

.link-preview-skeleton {
  display: block;
  height: 0.75rem;
  margin: 0.4rem 0;
  border-radius: var(--c2c-radius);
  background: var(--c2c-grey-lightest);

  &:first-child {
    width: 70%;
    height: 1rem;
  }

  &:last-child {
    width: 55%;
  }
}

.link-preview-enter-active,
.link-preview-leave-active {
  transition: opacity 0.15s;
}

.link-preview-enter-from,
.link-preview-leave-to {
  opacity: 0;
}

/* closing: no longer in the way of the mouse */
.link-preview-leave-active {
  pointer-events: none;
}

@media (prefers-reduced-motion: reduce) {
  .link-preview-enter-active,
  .link-preview-leave-active,
  .link-preview-photo :deep(img) {
    transition: none;
  }
}
</style>
