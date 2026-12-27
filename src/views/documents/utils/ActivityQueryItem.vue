<template>
  <!-- the activities of a list, on the line of its filters rather than in the menu of one of them -->
  <activity-picker v-model="value" class="activity-query-item" :activities="field.values as string[]" />
</template>

<script setup lang="ts">
import type { Ref } from 'vue';

import ActivityPicker from '@/components/generics/inputs/ActivityPicker.vue';
import { useQueryItem } from '@/js/composables/query-item';
import { fieldProperty } from '@/js/properties';

const props = defineProps(fieldProperty);

const value = useQueryItem(() => props.field!).value as Ref<string[]>;
</script>
