<template>
  <div class="past-bulletin">
    <fa-icon icon="history" class="past-bulletin-icon" />
    <div>
      <strong>{{ $gettext('Past bulletin: %{date}', { date }) }}</strong>
      <p>
        <span v-translate>It does not describe the current risk.</span>
        {{ ' ' }}
        <router-link :to="latest"><span v-translate>See the latest bulletin</span></router-link>
      </p>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router';

// the bulletin of a past outing: its day, already formatted, and where the latest one is
defineProps<{ date: string; latest: RouteLocationRaw }>();
</script>

<style scoped>
.past-bulletin {
  display: flex;
  gap: 0.6rem;
  margin-bottom: 0.75rem;
  padding: 0.5rem 0.75rem;
  border-radius: 6px;
  background: var(--app-accent-background);
  color: var(--c2c-text);
  font-size: 0.875rem;
  line-height: 1.35;
}

.past-bulletin-icon {
  flex: none;
  margin-top: 0.15rem;
}
</style>
