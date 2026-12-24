<template>
  <document-sheet class="map-document-sheet bulletin-sheet" :title="data.name ?? data.regionId" @close="$emit('close')">
    <template #icon><fa-icon icon="mountain" /></template>
    <template v-if="data.country" #subtitle>
      <span>{{ data.country }}</span>
    </template>

    <div v-if="data.rating" class="bulletin-sheet-rating">
      <!-- first, in the middle: what the card is for. Drawn as a path, not text: named for assistive technology -->
      <icon-bra
        class="bulletin-sheet-level"
        :size="120"
        :level="data.rating.level"
        role="img"
        :aria-label="$gettext('Danger level %{level}', { level: data.rating.level })"
      />
      <ul v-if="data.rating.problems.length">
        <li v-for="problem of data.rating.problems" :key="problem">
          <problem-icon :type="problem" :size="40" :title="problemLabel($gettext, problem)" />
        </li>
      </ul>
      <div class="bulletin-sheet-facts">
        <p v-if="data.rating.validEnd">
          <strong v-translate>Validity date:</strong> {{ formatDate(data.rating.validEnd) }}
        </p>
        <p v-if="data.rating.groupId" class="has-text-grey" v-translate>
          Shares this bulletin with neighbouring regions
        </p>
      </div>
    </div>
    <p v-else v-translate>No avalanche bulletin right now</p>

    <template #actions>
      <button type="button" class="button is-primary" @click="$emit('open-bulletin')">
        {{ $gettext('Bulletin details') }}
      </button>
    </template>
  </document-sheet>
</template>

<script setup lang="ts">
// the region clicked on the map: its rating, and the way to its bulletin
import type { PropType } from 'vue';

import IconBra from '@/components/generics/icons/IconBra.vue';
import ProblemIcon from '@/components/generics/icons/ProblemIcon.vue';
import DocumentSheet from '@/components/map/DocumentSheet.vue';
import { problemLabel } from '@/components/yeti/avalanche-bulletin';
import { useGlobalProperties } from '@/js/composables/global-properties';

export type BulletinSheetData = {
  regionId: string;
  name: string | null;
  country: string | null;
  rating: { level: number; groupId?: string; problems: string[]; validEnd?: string } | null;
};

defineProps({
  data: {
    type: Object as PropType<BulletinSheetData>,
    required: true,
  },
});
defineEmits<{ close: []; 'open-bulletin': [] }>();

const { $dateUtils } = useGlobalProperties();

const formatDate = (date: string) => $dateUtils.toLocalizedString(new Date(date), 'DD/MM/YYYY HH:mm');
</script>

<style scoped>
.bulletin-sheet-rating {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.6rem;
  text-align: center;

  ul {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.5rem;
  }
}

/* the drawing has some empty room above and under it */
.bulletin-sheet-level {
  margin: -1.4rem 0;
}

.bulletin-sheet-facts {
  font-size: 0.85rem;
}
</style>
