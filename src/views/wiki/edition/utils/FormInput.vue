<template>
  <input-activity
    v-if="field.name == 'activities'"
    v-show="visible"
    :has-error="hasError"
    show-labels
    :document-type="document.type"
    v-model="document.activities"
  />

  <input-event-activity
    v-else-if="field.name == 'event_activity'"
    v-show="visible"
    :has-error="hasError"
    show-labels
    v-model="document.event_activity"
  />

  <input-orientation v-else-if="field.name == 'orientations'" v-show="visible" v-model="document.orientations" />

  <div v-else-if="field.name == 'main_waypoint_id'" class="control select" :class="{ 'is-danger': hasError }">
    <select v-model="document.main_waypoint_id">
      <option :value="null" />
      <option
        v-for="waypoint of document.associations!.waypoints"
        :key="waypoint.document_id"
        :value="waypoint.document_id"
      >
        {{ $documentUtils.getDocumentTitle(waypoint) }}
      </option>
    </select>
  </div>

  <input-conditions-levels v-else-if="field.name == 'conditions_levels'" v-model="object[field.name]" />

  <input-markdown
    v-else-if="field.type == 'markdown'"
    v-show="visible"
    :placeholder="placeholder"
    :images="document.associations?.images ?? []"
    :documents="associatedDocuments"
    :suggestion-field="field.parent === 'locales' ? field.name : null"
    v-model="object[field.name]"
  />

  <input-document
    v-else-if="field.parent == 'associations'"
    :document-type="field.documentType"
    multiple
    clear-input-on-toggle
    :has-error="hasError"
    :load-suggestions="loadSuggestions"
    @add="$documentUtils.propagateProperties(document, $event)"
    v-model="object[field.name]"
  />

  <input-multi-select
    v-else-if="field.values && field.multiple"
    v-show="visible"
    :options="field.values"
    :required="field.required"
    :i18n="field.i18n"
    :i18n-context="field.i18nContext"
    :has-error="hasError"
    v-model="object[field.name]"
  />

  <input-date
    v-else-if="field.type === 'date'"
    :has-error="hasError"
    :min="dateMin"
    :max="dateMax"
    :required="field.required"
    v-model="object[field.name]"
  />

  <input-simple
    v-else-if="simpleInputType"
    v-show="visible"
    :prefix="prefix"
    @click-prefix="$emit('click-prefix')"
    :is-expanded="isExpanded"
    :postfix="unit || field.unit"
    :divisor="divisor"
    :type="field.type"
    :min="min || field.min"
    :max="max || field.maxFor(document)"
    :disabled="field.disabled"
    :placeholder="placeholder || $gettext(field.name)"
    :required="field.required"
    :i18n="field.i18n"
    :i18n-context="field.i18nContext"
    :options="field.values"
    :has-error="hasError"
    @update:model-value="$emit('input', $event)"
    @update:invalid="setRejectedInput"
    v-model="object[field.name]"
  />

  <input-yes-no
    v-else-if="field.type == 'boolean'"
    v-show="visible"
    v-model="object[field.name]"
    :nullable="field.nullable"
  />

  <input-datetime v-else-if="field.type == 'date_time'" v-show="visible" v-model="object[field.name]" />

  <div v-else class="notification is-danger">
    <!-- Should not happen, message to devs -->
    Unknown field type : {{ field.type }}
  </div>
</template>

<script setup lang="ts">
import dayjs from 'dayjs';
import { type PropType, computed } from 'vue';

import InputConditionsLevels from './InputConditionsLevels.vue';

import { documentProperty, fieldProperty } from '@/js/properties';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

const props = defineProps({
  ...fieldProperty,
  ...documentProperty,
  prefix: {
    type: String,
    default: null,
  },
  isExpanded: {
    type: Boolean,
    default: null,
  },
  placeholder: {
    type: String,
    default: undefined,
  },
  min: {
    type: String,
    default: undefined,
  },
  max: {
    type: String,
    default: undefined,
  },
  unit: {
    type: String,
    default: undefined,
  },
  divisor: {
    type: Number,
    default: undefined,
  },
  // the documents an association input proposes on focus (see InputDocument)
  loadSuggestions: {
    type: Function as PropType<() => Promise<C2cDocument[]>>,
    default: null,
  },
});

defineEmits(['click-prefix', 'input']);

// earliest and latest selectable dates of a date field, inclusive
const dateMin = computed(() => {
  const min = props.min || props.field.min;
  return min ? dayjs(min).format('YYYY-MM-DD') : undefined;
});

const dateMax = computed(() => {
  const max = props.max || props.field.max;
  return max ? dayjs(max).format('YYYY-MM-DD') : undefined;
});

// in edit mode, there is only one locale
const editedLocale = computed(() => props.document.locales![0]);

// the documents associated with the edited one, which its texts often name: proposed first by the link button of the
// markdown fields (not the images, inserted by their own button, nor the users)
const LINKED_ASSOCIATIONS = ['waypoints', 'routes', 'articles', 'books', 'areas', 'xreports', 'outings'] as const;
// the type of the documents of each list, for one given without it (its link is written from its type)
const ASSOCIATION_TYPES: Record<(typeof LINKED_ASSOCIATIONS)[number], string> = {
  waypoints: 'w',
  routes: 'r',
  articles: 'c',
  books: 'b',
  areas: 'a',
  xreports: 'x',
  outings: 'o',
};
const associatedDocuments = computed<C2cDocument[]>(() =>
  LINKED_ASSOCIATIONS.flatMap((name) =>
    (props.document.associations?.[name] ?? []).map((document) =>
      document.type ? document : { ...document, type: ASSOCIATION_TYPES[name] }
    )
  )
);

// what the field edits: its value is bound by the field name, whatever the type of the field

const object = computed<Record<string, any>>(() => {
  if (props.field.parent === 'document') {
    return props.document;
  }

  if (props.field.parent === 'locales') {
    return editedLocale.value;
  }

  if (props.field.parent === 'associations') {
    return props.document.associations!;
  }

  throw new Error(`Unexpected parent value : ${props.field.parent}`);
});

const visible = computed(() => props.field.isVisibleFor(props.document));
const simpleInputType = computed(() => ['text', 'number', 'url', 'tel'].includes(props.field.type));
const hasError = computed(() => props.field.error !== null);

// the text of a divided number was rejected: the edit form must not save the previous value (see Field.getError)
function setRejectedInput(rejected: boolean) {
  const field = props.field;
  field.rejectedInput = rejected;
}
</script>
