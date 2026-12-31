<template>
  <div ref="root" class="access-creation" role="group" :aria-label="$gettext('A new access')" tabindex="-1">
    <p class="has-text-weight-semibold">{{ $gettext('A new access') }}</p>
    <p class="intro">
      {{ $gettext('Only what is needed: the rest can be added later, on its page.') }}
    </p>

    <div class="columns is-multiline">
      <form-field class="is-6" :document="document" :field="fields.title" :placeholder="$gettext('Its name')" />
      <form-field class="is-6" :document="document" :field="fields.public_transportation_rating" />
    </div>

    <p class="label">
      {{ $gettext('Place the access on the map') }}
      <span v-if="unplaced" class="has-text-danger" role="alert">{{
        $filters.uppercaseFirstLetter($gettext('required field'))
      }}</span>
    </p>
    <map-input-row :document="document" :documents="around" />

    <div class="columns" @input="typing = true" @change="onElevationTyped">
      <form-field class="is-6" :document="document" :field="fields.elevation" />
    </div>

    <p class="intro">
      {{ notice ?? $gettext('The access is published right away, even if you do not save this page.') }}
    </p>
    <div class="actions">
      <button
        type="button"
        class="button is-primary create"
        :class="{ 'is-loading': saving }"
        :disabled="blocked"
        @click="create"
      >
        {{ $gettext('Create and link') }}
      </button>
      <button type="button" class="button cancel" :disabled="saving" @click="$emit('cancel')">
        {{ $gettext('Cancel') }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
// A new access, created without leaving the form that lacks it (AccessPanel.vue): only what the API requires, and the
// public transport. In the page, not in another tab: a phone may drop the tab left, and an installed app has none.
import { onMounted, reactive, ref, useTemplateRef, watch } from 'vue';

import FormField from './FormField.vue';
import MapInputRow from './MapInputRow.vue';
import { unshownErrorText } from './document-edition';

import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import { apiErrors } from '@/js/apis/c2c/api-errors';
import { trackStart } from '@/js/composables/access-suggestions';
import { useFormContainer } from '@/js/composables/form-registration';
import { useGlobalProperties } from '@/js/composables/global-properties';
import constants from '@/js/constants';
import type Field from '@/js/constants/Field';
import { DEM_ZOOM } from '@/js/geo/elevation';
import { fromLonLat, toLonLat } from '@/js/geo/projection';
import { toast } from '@/js/toast';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

const props = defineProps<{
  /** The document that lacks an access */
  reached: C2cDocument;
  /** Not now: the document is being saved, without the access */
  blocked?: boolean;
  /** What to know before creating it, out of the form of a document */
  notice?: string;
}>();
const emit = defineEmits<{ created: [access: C2cDocument]; cancel: [] }>();

const { $gettext, $documentUtils } = useGlobalProperties();

// its fields are not those of the section around: an error here is not one of the document edited
useFormContainer('formSection');

// copies: the definitions, which hold the errors, are shared with the form of the waypoint edited
const copy = (field: Field) =>
  Object.assign(Object.create(Object.getPrototypeOf(field)) as Field, field, { error: null });
const { title, elevation, public_transportation_rating } = constants.objectDefinitions.waypoint.fields;
const fields = reactive({
  title: copy(title),
  elevation: copy(elevation),
  public_transportation_rating: copy(public_transportation_rating),
}) as Record<string, Field>;

const document = ref($documentUtils.buildDocument('waypoint', props.reached.locales?.[0]?.lang ?? 'fr'));
document.value.waypoint_type = 'access';
// where the track starts, to move if needed. Not at the point of a document without track, a summit maybe
const start = trackStart(props.reached);
if (start) {
  document.value.geometry!.geom = JSON.stringify({ type: 'Point', coordinates: fromLonLat(start) });
}

// what the map opens on: the document, or its waypoints until it is placed
const placed = ({ geometry, waypoint_type }: C2cDocument) =>
  !!(geometry?.geom || geometry?.geom_detail) && waypoint_type !== 'virtual';
const around = placed(props.reached) ? [props.reached] : (props.reached.associations?.waypoints ?? []).filter(placed);

// told once the user asked to create it
const unplaced = ref(false);

// the elevation of the terrain model, unless the user typed one, even the same
let typed = false;
// its field gives the number once left only
let typing = false;
function onElevationTyped() {
  typing = false;
  typed = Number.isFinite(document.value.elevation);
}
let filling = false;
function fill(value: number | null) {
  filling = true;
  document.value.elevation = value;
  filling = false;
}
watch(
  () => document.value.geometry?.geom,
  async (geom) => {
    unplaced.value = false;
    if (!geom || typed || typing) {
      return;
    }
    // the one of the former place
    fill(null);
    try {
      const [lon, lat] = toLonLat((JSON.parse(geom) as { coordinates: number[] }).coordinates);
      const { sampleTerrain } = await import('@/components/map/map-3d-terrain');
      const [height] = await sampleTerrain([[lon, lat]], DEM_ZOOM);
      // moved again or typed meanwhile
      if (document.value.geometry?.geom === geom && !typed && !typing && height >= 0) {
        fill(Math.round(height));
      }
    } catch {
      // no terrain model: the user types it
    }
  },
  { immediate: true }
);

// an error goes once its field is changed
watch(
  () => document.value.locales![0].title,
  () => (fields.title.error = null)
);
watch(
  () => document.value.elevation,
  (value) => {
    fields.elevation.error = null;
    // emptied: the terrain model may fill it again
    typed = !filling && Number.isFinite(value);
  },
  // at once, while fill() runs
  { flush: 'sync' }
);

// the panel must not close the form meanwhile: the access would be published without being linked
const saving = defineModel<boolean>('saving', { default: false });

function isValid() {
  for (const field of Object.values(fields)) {
    field.error = field.getError(document.value, document.value.locales![0]);
  }
  // the API requires it, which the definition of the field does not say; 0 is the sea
  if (!fields.elevation.error && !Number.isFinite(document.value.elevation)) {
    fields.elevation.error = fields.elevation.getErrorObject('required field');
  }
  unplaced.value = !document.value.geometry?.geom;
  return !unplaced.value && Object.values(fields).every((field) => !field.error);
}

function create() {
  if (saving.value || props.blocked || !isValid()) {
    return;
  }
  saving.value = true;
  // what is published, whatever is changed in the form meanwhile
  const sent = JSON.parse(JSON.stringify(document.value)) as C2cDocument;
  (c2c.waypoint as DocumentService).create(sent).then(
    ({ data }) => {
      saving.value = false;
      // as the search gives the waypoints
      const { type, waypoint_type, elevation, public_transportation_rating, geometry, locales } = sent;
      const shown = { type, waypoint_type, elevation, public_transportation_rating, geometry, locales, areas: [] };
      emit('created', { ...shown, document_id: data.document_id });
    },
    (error: unknown) => {
      saving.value = false;
      for (const shown of apiErrors(error)) {
        const name = shown.name.split('.').at(-1)!;
        if (fields[name]) {
          fields[name].error = { ...shown, context: 'API message' };
        } else {
          toast({ message: unshownErrorText(name, shown, $gettext), type: 'is-danger', position: 'center' });
        }
      }
    }
  );
}

const root = useTemplateRef<HTMLElement>('root');
onMounted(() => {
  root.value?.scrollIntoView({ block: 'start' });
  root.value?.focus({ preventScroll: true });
});
</script>

<style scoped>
@import '@/assets/css/media.css';

.access-creation {
  margin-top: 0.75rem;
  border-top: 1px solid var(--app-border);
  padding-top: 0.75rem;
  /* under the navigation, when it opens */
  scroll-margin-top: 5rem;
}

.access-creation:focus {
  outline: none;
}

.intro {
  margin-bottom: 0.75rem;
  color: var(--app-text-muted);
  font-size: var(--c2c-size-7);
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

@media screen and (--c2c-mobile) {
  .actions .button {
    min-height: 44px;
  }
}
</style>
