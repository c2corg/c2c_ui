<template>
  <!-- a translated message whose %{placeholders} are filled by the slots of the same name: links, bold words, icons...
       <translated-parts :message="$gettext('I have read and agree to the %{terms}.')">
         <template #terms><router-link ...>{{ $gettext('terms of service') }}</router-link></template>
       </translated-parts>
       A placeholder without slot stays as it is -->
  <template v-for="(part, i) of parts" :key="i">
    <slot v-if="part.placeholder && $slots[part.placeholder]" :name="part.placeholder" />
    <template v-else>{{ part.text }}</template>
  </template>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import { messageParts } from '@/js/translations';

const props = defineProps<{ message: string }>();

const parts = computed(() => messageParts(props.message));
</script>
