<template>
  <div class="coordinate-input" @focusout="onFocusOut">
    <div class="coordinate-header">
      <span class="label mb-0">{{ $gettext('Coordinates') }}</span>
      <div class="buttons has-addons mb-0" role="group" :aria-label="$gettext('Format of the coordinates')">
        <button
          v-for="choice of formats"
          :key="choice.format"
          type="button"
          class="button is-small mb-0"
          :class="{ 'is-primary is-selected': choice.format === format }"
          :aria-pressed="choice.format === format"
          :title="choice.title"
          @click="choose(choice.format)"
        >
          {{ choice.label }}
        </button>
      </div>
    </div>

    <div class="columns">
      <div v-for="group of groups" :key="group.label" class="column">
        <div class="field">
          <label class="label" :for="`${id}-${group.boxes[0].name}`">{{ group.label }}</label>
          <div class="coordinate-boxes">
            <template v-for="box of group.boxes" :key="box.name">
              <div v-if="box.options" class="select" :class="{ 'is-danger': invalid(box.name) }">
                <select
                  :id="`${id}-${box.name}`"
                  :aria-label="box.ariaLabel"
                  :value="text(box.name)"
                  @change="onSelect(box.name, ($event.target as HTMLSelectElement).value)"
                >
                  <option v-for="option of box.options" :key="option" :value="option">{{ option }}</option>
                </select>
              </div>
              <template v-else>
                <input
                  :id="`${id}-${box.name}`"
                  type="text"
                  class="input"
                  :class="{ 'is-danger': invalid(box.name), 'is-part': box.width }"
                  :style="box.width ? { width: box.width } : undefined"
                  :inputmode="box.inputMode"
                  :aria-label="box.ariaLabel"
                  :aria-invalid="invalid(box.name)"
                  :aria-describedby="error ? `${id}-error` : undefined"
                  :placeholder="box.placeholder"
                  :value="text(box.name)"
                  autocomplete="off"
                  @input="drafts[box.name] = ($event.target as HTMLInputElement).value"
                  @keydown.enter.prevent="commit(false)"
                  @paste="onPaste($event, box.name)"
                />
                <span v-if="box.unit" class="coordinate-unit">{{ box.unit }}</span>
              </template>
            </template>
          </div>
        </div>
      </div>
    </div>
    <p v-if="error" :id="`${id}-error`" class="help is-danger coordinate-error" role="alert">
      {{ errorMessage(error.error) }}
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, useId, watch, type PropType } from 'vue';

import { useGlobalProperties } from '@/js/composables/global-properties';
import {
  availableFormats,
  boxesOf,
  hemispheresOf,
  parseAngle,
  readBoxes,
  splitAngle,
  type Axis,
  type BoxError,
  type Boxes,
  type CoordinateFormat,
} from '@/js/geo/coordinate-formats';
import { formatNumber } from '@/js/length-format';
import { useSyncedPreferencesStore } from '@/stores/synced-preferences';

const props = defineProps({
  // [longitude, latitude], null when the document has no point yet
  modelValue: {
    type: Array as unknown as PropType<[number, number] | null>,
    default: null,
  },
});

const emit = defineEmits<{ 'update:modelValue': [point: [number, number]] }>();

const { $gettext, $language } = useGlobalProperties();

const id = useId();

// the format chosen last, on all the devices of a signed-in user: a user of the Swiss grid finds it again on the next
// point
const preferences = useSyncedPreferencesStore();
const FORMAT_KEY = 'coordinates.format';
const chosen = computed<CoordinateFormat>(() => preferences.get<CoordinateFormat>(FORMAT_KEY) ?? 'decimal');

// LV95 near Switzerland only, UTM out of the poles; all of them while there is no point yet, to type it in any format
const available = computed<CoordinateFormat[]>(() =>
  props.modelValue ? availableFormats(...props.modelValue) : ['decimal', 'dms', 'dm', 'utm', 'lv95']
);
const format = computed<CoordinateFormat>(() => (available.value.includes(chosen.value) ? chosen.value : 'decimal'));

const formats = computed(() =>
  available.value.map((choice) => ({
    format: choice,
    ...{
      decimal: { label: $gettext('Decimal degrees'), title: $gettext('Decimal degrees') },
      dms: { label: `D° M' S"`, title: $gettext('Degrees, minutes, seconds') },
      dm: { label: `D° M.m'`, title: $gettext('Degrees and decimal minutes, as on most GPS') },
      utm: { label: 'UTM', title: 'UTM' },
      lv95: { label: 'LV95', title: $gettext('Swiss grid LV95') },
    }[choice],
  }))
);

interface Box {
  name: string;
  ariaLabel: string;
  unit?: string;
  placeholder?: string;
  inputMode?: 'text' | 'numeric' | 'decimal';
  // the boxes of an angle keep their size; a single box takes the whole column
  width?: string;
  options?: string[];
}

const single = (name: string, label: string, unit: string, inputMode: Box['inputMode'], placeholder = '') => ({
  label,
  boxes: [{ name, ariaLabel: label, unit, inputMode, placeholder }] as Box[],
});

const angleBoxes = (axis: Axis, label: string, withSeconds: boolean): Box[] => [
  {
    name: `${axis}-degrees`,
    ariaLabel: `${label}, ${$gettext('degrees')}`,
    unit: '°',
    inputMode: 'numeric',
    width: '4.5em',
  },
  {
    name: `${axis}-minutes`,
    ariaLabel: `${label}, ${$gettext('minutes')}`,
    unit: "'",
    inputMode: withSeconds ? 'numeric' : 'decimal',
    width: withSeconds ? '4.5em' : '6.5em',
  },
  ...(withSeconds
    ? [
        {
          name: `${axis}-seconds`,
          ariaLabel: `${label}, ${$gettext('seconds')}`,
          unit: '"',
          inputMode: 'decimal',
          width: '5.5em',
        } as Box,
      ]
    : []),
  { name: `${axis}-hemisphere`, ariaLabel: `${label}, ${$gettext('hemisphere')}`, options: hemispheresOf(axis) },
];

const groups = computed<{ label: string; boxes: Box[] }[]>(() => {
  switch (format.value) {
    case 'dms':
    case 'dm':
      return [
        { label: $gettext('Longitude'), boxes: angleBoxes('lon', $gettext('Longitude'), format.value === 'dms') },
        { label: $gettext('Latitude'), boxes: angleBoxes('lat', $gettext('Latitude'), format.value === 'dms') },
      ];
    case 'utm':
      return [
        single('zone', $gettext('UTM zone'), '', 'text', '31T'),
        single('easting', $gettext('Easting'), 'm', 'numeric'),
        single('northing', $gettext('Northing'), 'm', 'numeric'),
      ];
    case 'lv95':
      return [
        single('east', $gettext('Easting'), 'm', 'numeric', '2600000'),
        single('north', $gettext('Northing'), 'm', 'numeric', '1200000'),
      ];
    default:
      return [
        single('lon', $gettext('Longitude'), '°E', 'decimal'),
        single('lat', $gettext('Latitude'), '°N', 'decimal'),
      ];
  }
});

// with the decimal separator of the UI language
const number = (value: number, decimals: number) =>
  formatNumber(value, $language.current, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

// what the boxes show for the point; empty without a point, the hemispheres north and east
const shown = computed<Boxes>(() => {
  if (props.modelValue) return boxesOf(format.value, ...props.modelValue, number);
  const empty: Boxes = {};
  for (const group of groups.value) {
    for (const box of group.boxes) empty[box.name] = box.options ? box.options[0] : '';
  }
  return empty;
});

// what is typed and not read yet, by box
const drafts = reactive<Record<string, string>>({});
const error = ref<{ error: BoxError; boxes: string[] } | null>(null);

const text = (name: string) => drafts[name] ?? shown.value[name] ?? '';
const invalid = (name: string) => !!error.value?.boxes.includes(name);

function reset() {
  for (const name of Object.keys(drafts)) delete drafts[name];
  error.value = null;
}

// the point moved on the map, or another document: what was typed is dropped
watch(() => props.modelValue, reset);

// the boxes of another format: also when it is chosen in another tab
watch(format, reset);

function choose(choice: CoordinateFormat) {
  preferences.set(FORMAT_KEY, choice);
}

/**
 * Reads the boxes and moves the point. While a point is typed in empty boxes, the ones not reached yet are no error:
 * `waiting` leaves them, until Enter or the focus leaves the coordinates. From one box to the next, the point does not
 * move: `move` is false
 */
function commit(waiting: boolean, move = !waiting) {
  if (Object.keys(drafts).length === 0) return;
  const boxes = { ...shown.value, ...drafts };
  const result = readBoxes(format.value, boxes);
  if ('point' in result) {
    if (!move) {
      error.value = null;
      return;
    }
    // the same point: the boxes show it again as they write it (45,5 for 45.5)
    reset();
    emit('update:modelValue', result.point);
    return;
  }
  const untouched = result.boxes.every((name) => !(boxes[name] ?? '').trim() && drafts[name] === undefined);
  error.value = waiting && untouched ? null : result;
}

function onFocusOut(event: FocusEvent) {
  const root = event.currentTarget as HTMLElement;
  // from one box to the next: the point is read when the focus leaves the coordinates, as a whole
  if (event.relatedTarget instanceof Node && root.contains(event.relatedTarget)) {
    commit(true);
    return;
  }
  commit(false);
}

function onSelect(name: string, value: string) {
  drafts[name] = value;
  commit(true, true);
}

// a whole angle pasted in one of its boxes (45°10'58"N): it fills them all
function onPaste(event: ClipboardEvent, name: string) {
  if (format.value !== 'dms' && format.value !== 'dm') return;
  const pasted = event.clipboardData?.getData('text') ?? '';
  const axis = name.split('-')[0] as Axis;
  // a single number is typed in its box as usual
  if (!/[^\d.,\s]/.test(pasted.trim()) && pasted.trim().split(/\s+/).length < 2) return;
  const value = parseAngle(pasted, axis);
  if (value === null) return;
  event.preventDefault();
  const parts = splitAngle(value, axis, format.value === 'dms');
  drafts[`${axis}-degrees`] = String(parts.degrees);
  drafts[`${axis}-minutes`] = format.value === 'dms' ? String(parts.minutes) : number(parts.minutes, 3);
  if (parts.seconds !== undefined) drafts[`${axis}-seconds`] = number(parts.seconds, 1);
  drafts[`${axis}-hemisphere`] = parts.hemisphere;
  commit(true, true);
}

function errorMessage(code: BoxError): string {
  switch (code) {
    case 'decimal-lon':
      return $gettext('Longitude: a number from -180 to 180');
    case 'decimal-lat':
      return $gettext('Latitude: a number from -90 to 90');
    case 'degrees-lon':
      return $gettext('Degrees: a whole number from 0 to 180');
    case 'degrees-lat':
      return $gettext('Degrees: a whole number from 0 to 90');
    case 'minutes-whole':
      return $gettext('Minutes: a whole number from 0 to 59');
    case 'minutes':
      return $gettext('Minutes: a number from 0 to 59.999');
    case 'seconds':
      return $gettext('Seconds: a number from 0 to 59.9');
    case 'angle-lon':
      return $gettext('A longitude is at most 180°');
    case 'angle-lat':
      return $gettext('A latitude is at most 90°');
    case 'utm-zone':
      return $gettext('UTM zone: a number from 1 to 60 and a band letter from C to X, such as 31T');
    case 'utm-easting':
      return $gettext('UTM easting: from 100000 to 900000 m');
    case 'utm-northing':
      return $gettext('UTM northing: from 0 to 10000000 m');
    case 'utm-band':
      return $gettext('The band letter of the zone does not match the northing: check one or the other');
    case 'lv95-east':
      return $gettext('LV95 easting: from 2480000 to 2840000 m');
    case 'lv95-north':
      return $gettext('LV95 northing: from 1070000 to 1300000 m');
    case 'lv95-outside':
      return $gettext('These LV95 coordinates are outside Switzerland and Liechtenstein');
  }
}
</script>

<style scoped>
.coordinate-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem 1rem;
  margin-bottom: 0.75rem;
}

.coordinate-boxes {
  display: flex;
  align-items: center;
  gap: 0.25rem;
}

.coordinate-boxes .input:not(.is-part) {
  flex: 1;
  min-width: 0;
}

.coordinate-boxes .input.is-part {
  flex: none;
  text-align: right;
}

.coordinate-boxes .select {
  margin-left: 0.5rem;
}

.coordinate-unit {
  min-width: 0.75em;
  color: var(--c2c-grey);
}

.coordinate-error {
  margin-top: -0.5rem;
}
</style>
