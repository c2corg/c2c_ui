<template>
  <p class="access-reminder mb-4" role="status">
    <template v-if="linked">
      <fa-icon icon="check" class="has-text-success mr-1" />
      <span>{{
        $ngettext(
          '%{n} access added. It is saved with the route.',
          '%{n} accesses added. They are saved with the route.',
          linked
        )
      }}</span>
    </template>
    <template v-else>
      {{ $gettext('No access linked yet.') }}
      <a :href="`#${ACCESS_PANEL_ID}`" @click.prevent="showPanel">{{ $gettext('See the suggestions') }}</a>
      <span class="ml-1 muted">{{ $gettext('You can save without it.') }}</span>
    </template>
  </p>
</template>

<script setup lang="ts">
// Above the Save button of a route without access: a reminder, never a condition to save
import { ACCESS_PANEL_ID } from './AccessPanel.vue';

defineProps<{ linked: number }>();

function showPanel() {
  const panel = document.getElementById(ACCESS_PANEL_ID);
  panel?.scrollIntoView({ block: 'start' });
  panel?.focus({ preventScroll: true });
}
</script>

<style scoped>
.muted {
  color: var(--app-text-muted);
}
</style>
