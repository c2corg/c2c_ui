<template>
  <div v-if="field !== undefined" class="field">
    <div v-if="field.queryMode === 'valuesRangeSlider'" class="control">
      <query-item-slider-label :field="field" :value="value" :label-id="sliderLabelId" />
      <input-slider
        v-model="valueIndexes"
        :max="fieldValues().length - 1"
        :format="formatValueIndex"
        :aria-labelledby="sliderLabelId"
        marks
      />
    </div>

    <div v-else-if="field.queryMode === 'numericalRangeSlider'" class="control">
      <query-item-slider-label :field="field" :value="value" :label-id="sliderLabelId" />
      <input-slider
        v-model="value"
        :min="field.min"
        :max="field.max"
        :step="interval"
        :aria-labelledby="sliderLabelId"
      />
    </div>

    <div v-else-if="field.queryMode === 'multiSelect'" class="control">
      <label class="label">
        {{ $filters.uppercaseFirstLetter($gettext(field.name)) }}
      </label>

      <multiselect
        v-model="value"
        :options="fieldValues()"
        :custom-label="field.i18n ? gettext : undefined"
        :placeholder="$gettext('Select option')"
        :select-label="$gettext('Press enter to select')"
        :multiple="true"
      />
    </div>

    <div v-else-if="field.queryMode === 'orientations'" class="level">
      <input-orientation v-model="value" class="level-item" />
    </div>

    <div v-else-if="field.queryMode === 'input'" class="control">
      <label class="label" v-if="!hideLabel">
        {{ $filters.uppercaseFirstLetter($gettext(field.name)) }}
      </label>
      <input :type="field.type" :value="value" @input="oninput" class="input" :placeholder="$gettext(field.name)" />
    </div>

    <div v-else-if="field.queryMode === 'tristate'" class="control">
      <label class="label">
        {{ $filters.uppercaseFirstLetter($gettext(field.label ?? field.name)) }}
      </label>

      <multiselect
        v-model="value"
        :options="field.nullable ? ['yes', 'no', 'no info'] : ['yes', 'no']"
        :custom-label="gettext"
        :placeholder="$gettext('Select option')"
        :select-label="$gettext('Press enter to select')"
      />
    </div>

    <div v-else-if="field.queryMode === 'checkbox'" class="control">
      <input-checkbox v-model="value">
        {{ $gettext(field.label ?? field.name) }}
      </input-checkbox>
    </div>

    <div v-else-if="field.queryMode === 'activities'" class="control">
      <input-activity v-model="value" :show-labels="showLabels" />
    </div>

    <div v-else-if="field.queryMode === 'date'">
      <date-query-item />
    </div>

    <div v-else-if="field.queryMode === 'dates'">
      <dates-query-item />
    </div>

    <div v-else class="notification is-danger">
      <!-- Should not happen, message for devs -->
      Please fill queryMode for {{ field.name }}
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, type PropType, type Ref } from 'vue';

import DateQueryItem from './DateQueryItem.vue';
import DatesQueryItem from './DatesQueryItem.vue';
import QueryItemSliderLabel from './QueryItemSliderLabel.vue';

import { useGlobalProperties } from '@/js/composables/global-properties';
import { useQueryItem } from '@/js/composables/query-item';
import { useValueText } from '@/js/composables/value-text';
import debounce from '@/js/debounce';
import { fieldProperty } from '@/js/properties';
import { nextUid } from '@/js/uid';

const Multiselect = defineAsyncComponent(() => import('vue-multiselect'));

const props = defineProps({
  ...fieldProperty,
  hideLabel: {
    type: Boolean,
    default: false,
  },
  // the name of each activity under its icon
  showLabels: {
    type: Boolean,
    default: false,
  },
  // the key of the query that holds the value, when it is not the one of the field (url): a filter that is not one of the
  // page, and goes in the URL with its own name (the activities of the overlays of the map, overlay-activities.ts)
  urlKey: {
    type: String,
    default: undefined,
  },
  // what the inputs show, when it is not what the field reads in the URL: a value cleaned up by who filters on it
  read: {
    type: Function as PropType<() => unknown>,
    default: undefined,
  },
});

const { $gettext } = useGlobalProperties();
const valueText = useValueText();
// the value of the url, as the inputs take it
const value = useQueryItem(() => props.field, { key: () => props.urlKey, read: props.read }).value as Ref<any>;
const uid = nextUid();

// the field name names the slider handles for assistive technologies
const sliderLabelId = `query-slider-label-${uid}`;

const fieldValues = () => props.field.values as string[];

// a range of field.values (ratings...): the slider works on their indexes
const valueIndexes = computed({
  get() {
    return (value.value as string[]).map((v) => fieldValues().indexOf(v));
  },
  set(indexes: number[]) {
    value.value = indexes.map((index) => fieldValues()[index]);
  },
});

const interval = computed(() => {
  const scope = props.field.max! - props.field.min!;

  if (scope < 300) {
    return 1;
  } else if (scope < 1000) {
    return 5;
  } else if (scope < 3000) {
    return 10;
  } else {
    return 25;
  }
});

function formatValueIndex(index: number) {
  const fieldValue = fieldValues()[Math.round(index)];
  return props.field.i18n ? gettext(fieldValue) : fieldValue;
}

function gettext(key: string) {
  return valueText(key, props.field.i18nContext);
}

// for simple input, add a small delay (avoir spamming API, and url history)
const oninput = debounce((event: Event) => {
  value.value = (event.target as HTMLInputElement).value;
}, 300);
</script>

<style src="vue-multiselect/dist/vue-multiselect.css"></style>

<!-- The dark theme of vue-multiselect: its stylesheet has its own palette (white, #35495e, the green #41b883) and no
     variable to follow. The green highlight under white text is 2.4:1: the brand blue (white on it 4.7:1) on the dark theme -->
<style>
@media screen {
  html[data-theme='dark'] .multiselect {
    color: var(--c2c-text);
  }

  html[data-theme='dark'] .multiselect__tags,
  html[data-theme='dark'] .multiselect__input,
  html[data-theme='dark'] .multiselect__single,
  html[data-theme='dark'] .multiselect__spinner {
    border-color: var(--app-control-border);
    background: var(--app-field-background);
    color: var(--c2c-text);
  }

  html[data-theme='dark'] .multiselect__input::placeholder,
  html[data-theme='dark'] .multiselect__placeholder {
    color: var(--app-text-muted);
  }

  html[data-theme='dark'] .multiselect__content-wrapper {
    border-color: var(--app-control-border);
    background: var(--app-field-background);
  }

  html[data-theme='dark'] .multiselect__option--selected {
    background: var(--c2c-white-ter);
    color: var(--c2c-text);
  }

  html[data-theme='dark'] .multiselect__option--highlight,
  html[data-theme='dark'] .multiselect__option--highlight::after {
    background: var(--c2c-primary);
    color: #fff;
  }

  /* a selected option under the pointer offers to remove it: a red with white text at 4.5:1 or more */
  html[data-theme='dark'] .multiselect__option--selected.multiselect__option--highlight,
  html[data-theme='dark'] .multiselect__option--selected.multiselect__option--highlight::after {
    background: hsl(348, 70%, 42%);
    color: #fff;
  }

  html[data-theme='dark'] .multiselect__option--disabled,
  html[data-theme='dark'] .multiselect--disabled .multiselect__current,
  html[data-theme='dark'] .multiselect--disabled .multiselect__select {
    background: var(--c2c-white-ter) !important;
    color: var(--app-text-muted) !important;
  }

  /* the chips of a multiple selection: the brand blue instead of the green, white text */
  html[data-theme='dark'] .multiselect__tag {
    background: var(--c2c-primary);
    color: #fff;
  }

  html[data-theme='dark'] .multiselect__tag-icon::after {
    color: rgba(255, 255, 255, 0.75);
  }

  html[data-theme='dark'] .multiselect__tag-icon:hover::after,
  html[data-theme='dark'] .multiselect__tag-icon:focus::after {
    color: #fff;
  }
}
</style>

<style scoped>
/*
If a multi select is below a slider, multi select  popup is bellow slider elements.
set z-index to 6 (5 is the highest slider z-index value) to fix this
*/
.multiselect--active {
  z-index: 6;
}
</style>
