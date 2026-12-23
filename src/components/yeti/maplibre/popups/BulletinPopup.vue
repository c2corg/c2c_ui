<template>
  <div class="bulletins-popup" @pointermove.stop>
    <button class="delete is-small button-close" :aria-label="$gettext('Close')" @click="$emit('close')"></button>
    <p class="title is-6 mb-1">{{ data.name ?? data.regionId }}</p>
    <p v-if="data.country" class="is-size-7 has-text-centered country-name mb-2">{{ data.country }}</p>

    <div v-if="data.rating" class="has-text-centered">
      <!-- the level is drawn as a path, not text: named for assistive technology -->
      <icon-bra
        :size="70"
        :level="data.rating.level"
        role="img"
        :aria-label="$gettext('Danger level %{level}', { level: data.rating.level })"
      />
      <p v-if="data.rating.validEnd" class="is-size-7">
        <strong v-translate>Validity date:</strong> {{ formatDate(data.rating.validEnd) }}
      </p>
      <p v-if="data.rating.groupId" class="is-size-7 has-text-grey" v-translate>
        Shares this bulletin with neighbouring regions
      </p>
      <ul v-if="data.rating.problems.length" class="problems is-flex is-justify-content-center mt-1 mb-2">
        <li v-for="problem of data.rating.problems" :key="problem">
          <problem-icon :type="problem" :size="36" :title="problemLabel($gettext, problem)" />
        </li>
      </ul>
    </div>
    <p v-else class="is-size-7 has-text-centered py-3" v-translate>No avalanche bulletin right now</p>

    <div class="has-text-centered pb-2">
      <button class="button is-primary is-small" @click="$emit('open-bulletin')">
        <span v-translate>Bulletin details</span>
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
// the region clicked on the map: its rating, and the way to its bulletin
import type { PropType } from 'vue';

import IconBra from '@/components/generics/icons/IconBra.vue';
import ProblemIcon from '@/components/generics/icons/ProblemIcon.vue';
import { problemLabel } from '@/components/yeti/avalanche-bulletin';
import { useGlobalProperties } from '@/js/composables/global-properties';

export type BulletinPopupData = {
  regionId: string;
  name: string | null;
  country: string | null;
  rating: { level: number; groupId?: string; problems: string[]; validEnd?: string } | null;
};

defineProps({
  data: {
    type: Object as PropType<BulletinPopupData>,
    required: true,
  },
});
defineEmits<{ close: []; 'open-bulletin': [] }>();

const { $dateUtils } = useGlobalProperties();

const formatDate = (date: string) => $dateUtils.toLocalizedString(new Date(date), 'DD/MM/YYYY HH:mm');
</script>

<style scoped>
.bulletins-popup {
  width: 260px;
  max-width: 100%;
  background: var(--app-surface);
  color: var(--c2c-text);
  border-radius: 4px;
  box-shadow:
    0 0 3px rgba(4%, 4%, 4%, 0.5),
    0 3px 8px rgba(4%, 4%, 4%, 0.5);
  overflow: hidden;
  padding: 2rem 0.75rem 0;
  position: relative;
}
.country-name {
  opacity: 0.75;
}
.problems {
  gap: 0.5rem;
  flex-wrap: wrap;
}
.button-close {
  position: absolute;
  top: 4px;
  right: 4px;
}
</style>
