<template>
  <!-- This a generic component that display field value of a document for any kind of field  -->
  <span>
    <activities v-if="field.name == 'activities'" :activities="document.activities" class="has-text-secondary" />

    <template v-else-if="field.name == 'image_type'">
      <a
        v-if="value === 'personal'"
        :href="'https://creativecommons.org/licenses/by-nc-nd/3.0/deed.' + $language.current"
        >{{ $gettext(value, field.i18nContext) }}</a
      >
      <a
        v-else-if="value === 'collaborative'"
        :href="'https://creativecommons.org/licenses/by-sa/3.0/deed.' + $language.current"
        >{{ $gettext(value, field.i18nContext) }}</a
      >
      <span v-else-if="value === 'copyright'">{{ $gettext(value, field.i18nContext) }}</span>
    </template>

    <template v-else-if="field.type === 'url'">
      <a v-if="urlHref" :href="urlHref" :rel="urlRel">{{ value }}</a>
      <span v-else>{{ value }}</span>
      <!-- for a moderator: the address needs a look (link-marks.ts) -->
      <router-link
        v-if="urlMark"
        :to="linkMarkRoute(urlMark.url)"
        class="link-mark tag is-light ml-1 no-print"
        :class="linkMarkClass(urlMark)"
        :title="linkMarkTitle(urlMark, $gettext)"
        >{{ linkMarkLabel(urlMark, $gettext) }}</router-link
      >
    </template>

    <span v-else-if="field.type === 'date_time'">{{ $dateUtils.toLocalizedStringAt(value, 'lll', timeZone) }}</span>

    <best-periods v-else-if="field.name === 'best_periods'" :months="value" />

    <textual-array
      v-else-if="isArray"
      :array="value"
      :i18n="field.i18n"
      :i18n-context="field.i18nContext"
      :sort-values="sortValues"
    />

    <span v-else-if="typeof value === 'boolean'">
      <span v-if="value" v-translate>yes</span>
      <span v-else v-translate>no</span>
    </span>

    <span v-else-if="field.i18n">{{ $gettext(value, field.i18nContext) }}</span>

    <!-- no line break between prefix, value and unit: the templates keep whitespace, it would render as a space -->
    <span v-else
      ><span v-if="showPrefix">{{ prefix || field.prefix }}</span
      >{{ shown.value }}</span
    ><template v-if="showUnit"
      ><template v-if="!field.skipSpaceBeforeUnit">&nbsp;</template>{{ shown.unit }}</template
    ></span
  >
</template>

<script setup lang="ts">
import { computed } from 'vue';

import { useGlobalProperties } from '@/js/composables/global-properties';
import { useTimeZone } from '@/js/composables/time-zone';
import { formatLength } from '@/js/length-format';
import { injectLinkMarks, linkMarkClass, linkMarkLabel, linkMarkRoute, linkMarkTitle } from '@/js/link-marks';
import { documentProperty, fieldProperty } from '@/js/properties';

const props = defineProps({
  ...documentProperty,
  ...fieldProperty,
  unit: {
    type: String,
    default: null,
  },
  divisor: {
    type: Number,
    default: null,
  },
  sortValues: {
    type: Boolean,
    default: false,
  },
  prefix: {
    type: String,
    default: null,
  },
});

// the value of the field, of any type (string, number, list...)

const value = computed<any>(() => props.document[props.field.name]);
// a date and time (the shot of an image) in the time zone of the place of the document: looked up for those only
const timeZone = useTimeZone(() =>
  props.field.type === 'date_time' && value.value ? props.document.geometry?.geom : null
);

const { $language, $gettext } = useGlobalProperties();

// the value and unit shown: a length in metres shown in km gets the unit that suits its size (560 m, 4.5 km, 12 km)
const shown = computed(() => {
  const unit = props.unit || props.field.unit;

  if (props.divisor === 1000 && unit === 'km' && typeof value.value === 'number') {
    return formatLength(value.value, $language?.current);
  }

  return { value: props.divisor ? Math.round(value.value / props.divisor) : value.value, unit };
});

// the link of a url field: http(s) only, https for a bare domain; else (an email address, a text) no link
const urlHref = computed(() => {
  if (props.field.type !== 'url' || typeof value.value !== 'string') {
    return null;
  }
  const url = value.value.trim();
  if (/^https?:\/\/\S+$/i.test(url)) {
    return url;
  }
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(url)) {
    return `https://${url}`;
  }
  return null;
});

// written by contributors: the search engines credit it only when the API knows it fine (checked, reviewed genuine,
// trusted site: `url_credited`, given with the cooked document), as the links of the texts
const urlRel = computed(() => (props.document[`${props.field.name}_credited`] === true ? undefined : 'nofollow ugc'));

// for a moderator on a document page: the mark of the address, if it needs a look
const linkMarks = injectLinkMarks();
const urlMark = computed(() => (urlHref.value && linkMarks?.value.get(urlHref.value)) || null);

const isArray = computed(() => Array.isArray(value.value));

const showUnit = computed(() => (props.unit || props.field.unit) && value.value !== null && value.value !== undefined);

const showPrefix = computed(
  () => (props.prefix || props.field.prefix) && value.value !== null && value.value !== undefined
);
</script>
