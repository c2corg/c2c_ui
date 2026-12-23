<template>
  <div class="danger-cell">
    <span v-if="row.status === 'none'" class="note">{{ $gettext('no current bulletin') }}</span>
    <template v-else>
      <template v-if="row.status === 'expired'">
        <span class="danger is-expired" :title="$gettext('This bulletin is over')">
          <span aria-hidden="true">{{ row.day!.danger.max ?? '?' }}</span>
          <span v-if="row.day!.danger.max !== null" class="is-sr-only">
            {{ $gettext('Danger %{level} of 5', { level: row.day!.danger.max }) }}
          </span>
        </span>
        <span class="expired-note">{{ $gettext('expired') }}</span>
      </template>
      <span v-else-if="row.danger === null" class="note">{{ $gettext('no rating') }}</span>
      <span
        v-else
        class="danger"
        :style="{ backgroundColor: dangerColor(row.danger) }"
        :title="$gettext('Danger %{level} of 5', { level: row.danger })"
      >
        <span aria-hidden="true">{{ row.danger }}</span>
        <span class="is-sr-only">{{ $gettext('Danger %{level} of 5', { level: row.danger }) }}</span>
      </span>
      <!-- the day of the table is above it: here only when this one is for another day -->
      <span v-if="row.day!.date !== commonDate" class="note other-day">
        {{ $gettext('for %{date}', { date: shortDay(row.day!.date, $language.current) }) }}
      </span>
    </template>
  </div>
</template>

<script setup lang="ts">
import type { PropType } from 'vue';

import type { RegionRow } from './conditions';
import { shortDay } from './conditions-format';

import { dangerColor } from '@/js/danger-colors';

defineProps({
  row: {
    type: Object as PropType<RegionRow>,
    required: true,
  },
  // the day of most of the dangers of the table
  commonDate: {
    type: String as PropType<string | null>,
    default: null,
  },
});
</script>

<style scoped>
.danger-cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.1rem;
}

/* the colours of the danger are the same on both themes, and so is the text on them */
.danger {
  display: inline-block;
  min-width: 1.8em;
  padding: 0 0.3em;
  border-radius: var(--c2c-radius);
  color: var(--c2c-black);
  font-weight: bold;
  line-height: 1.8em;
  text-align: center;
}

.danger.is-expired {
  border: 1px dashed var(--app-control-border);
  color: var(--app-text-muted);
  text-decoration: line-through;
}

.note,
.expired-note {
  font-size: var(--c2c-size-7);
  line-height: 1.2;
  text-align: center;
}

.note {
  color: var(--app-text-muted);
}

.expired-note {
  color: var(--c2c-red);
  font-weight: bold;
}
</style>
