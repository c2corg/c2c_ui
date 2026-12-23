<template>
  <!-- the PDF of Météo-France, else the page of the service when it has one -->
  <a v-if="url" :href="url" target="_blank" rel="noopener" class="bulletin-link" :title="label">
    <fa-icon :icon="pdf ? 'file-lines' : 'external-link-alt'" />
    <span :class="iconOnly ? 'is-sr-only' : 'ml-1'">{{ label }}</span>
  </a>
</template>

<script setup lang="ts">
import { computed, type PropType } from 'vue';

import type { RegionRow } from './conditions';

import avalancheBulletins from '@/js/apis/avalanche-bulletin-service';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { httpUrl } from '@/js/http-url';

const props = defineProps({
  row: {
    type: Object as PropType<RegionRow>,
    required: true,
  },
  iconOnly: {
    type: Boolean,
    default: false,
  },
});

const { $gettext } = useGlobalProperties();

const pdf = computed(() => !!props.row.region?.hasPdf);
const url = computed(() =>
  pdf.value ? avalancheBulletins.pdfUrl(props.row.id) : httpUrl(props.row.region?.service?.url ?? undefined)
);
const label = computed(() =>
  pdf.value
    ? $gettext('PDF bulletin of %{name}', { name: props.row.name })
    : $gettext('Website of %{service}', { service: props.row.region?.service?.name ?? '' })
);
</script>
