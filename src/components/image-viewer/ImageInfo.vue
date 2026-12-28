<template>
  <!-- the wheel scrolls the panel: it does not reach the viewer, which closes on a wheel elsewhere -->
  <div class="image-info has-text-light" v-if="visible" @wheel.passive.stop>
    <h3 class="title is-3 has-text-light" v-translate>Infos</h3>

    <div v-if="document">
      <p v-if="document.date_time">
        <fa-icon icon="calendar" />
        <label>
          {{ $dateUtils.toLocalizedStringAt(document.date_time, 'lll', timeZone) }}
        </label>
      </p>

      <p v-if="document.cooked.title">
        <fa-icon icon="tag" />
        <label>
          {{ document.cooked.title }}
        </label>
      </p>

      <p v-if="author">
        <fa-icon icon="user" />
        <label>
          {{ author }}
        </label>
      </p>

      <markdown v-if="document.cooked.summary" class="is-italic" :content="document.cooked.summary" />
      <markdown v-if="document.cooked.description" :content="document.cooked.description" />

      <p v-if="document.image_type">
        <icon-creative-commons />
        <label>
          {{ $gettext(document.image_type, 'image_types') }}
        </label>
      </p>

      <h4 class="title is-4 has-text-light" v-translate>Settings</h4>

      <ul>
        <li v-if="document.camera_name">{{ document.camera_name }}</li>
        <li v-if="document.exposure_time" :title="$gettext('exposure_time')">
          {{ formatExposureTime(document.exposure_time) }}
        </li>
        <li v-if="document.fnumber" :title="$gettext('fnumber')">f/{{ document.fnumber }}</li>
        <li v-if="document.focal_length" :title="$gettext('focal_length')">{{ document.focal_length }}&nbsp;mm</li>
        <li v-if="document.iso_speed" :title="$gettext('iso_speed')">{{ document.iso_speed }} ISO</li>
        <li v-if="document.width && document.height" :title="$gettext('resolution')">
          {{ document.height }} x {{ document.width }} <span v-translate>pixels</span>
        </li>
      </ul>

      <template v-if="associatedDocuments.length">
        <h4 class="title is-4 has-text-light">{{ $filters.uppercaseFirstLetter($gettext('associations')) }}</h4>

        <ul>
          <li v-for="associated of associatedDocuments" :key="associated.document_id">
            <document-link :document="associated" class="associated-link has-text-light">
              <icon-document :document-type="associated.documentType" fixed-width class="associated-icon" />
              <document-title :document="associated" uppercase-first-letter />
            </document-link>
          </li>
        </ul>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';

import type { ApiData } from '@/js/apis/BaseApi';
import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { useTimeZone } from '@/js/composables/time-zone';
import { formatExposureTime } from '@/js/exposure-time';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

const { $language } = useGlobalProperties();

const promise = ref<Partial<ApiData>>({});
const visible = ref(false);

const document = computed(() => promise.value.data ?? null);
// the time of the image in the time zone of its place
const timeZone = useTimeZone(() => (document.value?.date_time ? document.value.geometry?.geom : null));
// the documents the image is associated with, shown in the viewer without opening the image page; areas (automatic),
// other images and users (the author is above) are left out
const ASSOCIATION_TYPES = [
  ['outings', 'outing'],
  ['routes', 'route'],
  ['waypoints', 'waypoint'],
  ['articles', 'article'],
  ['books', 'book'],
  ['xreports', 'xreport'],
] as const;

const associatedDocuments = computed(() => {
  const associations = document.value?.associations ?? {};
  return ASSOCIATION_TYPES.flatMap(([key, documentType]) =>
    ((associations[key] ?? []) as C2cDocument[]).map((associated) => ({ ...associated, documentType }))
  );
});

const author = computed(() => (document.value!.author ? document.value!.author : document.value!.creator?.name));

function show(documentId: number) {
  visible.value = true;
  promise.value = (c2c.image as DocumentService).getCooked(
    documentId,
    c2c.getApiLang($language.current ?? undefined)!,
    {
      view: true,
    }
  );
}

function hide() {
  visible.value = false;
}

function toggle(documentId: number) {
  if (visible.value) {
    hide();
  } else {
    show(documentId);
  }
}

// the image viewer shows and hides the infos of its current image, and keeps its buttons while they are shown
defineExpose({ show, hide, toggle, visible });
</script>

<style scoped>
.image-info {
  background: rgba(0, 0, 0, 0.7);
  padding: 1rem;
  /* a long list of associated documents (a topo of a whole crag) scrolls inside the panel */
  overflow-y: auto;
}

/* a section title is apart from the section above, close to its own content */
.image-info .title {
  margin-bottom: 0.5rem;
}

.image-info h4.title {
  margin-top: 1.5rem;
}

/* a long title wraps beside its icon, not under it */
.associated-link {
  display: flex;
  gap: 0.5em;
  align-items: baseline;
}

/* the icon keeps its width beside a long title */
.associated-icon {
  flex-shrink: 0;
}
</style>
