<template>
  <p class="access-reminder mb-4" role="status">
    <template v-if="linked">
      <fa-icon icon="check" class="has-text-success mr-1" />
      <span>{{
        $ngettext(
          '%{n} access added. It is saved with this page.',
          '%{n} accesses added. They are saved with this page.',
          linked
        )
      }}</span>
    </template>
    <template v-else>
      {{ $gettext('No access linked yet.') }}
      <a :href="`#${ACCESS_PANEL_ID}`" @click.prevent="$emit('show')">{{ $gettext('See the suggestions') }}</a>
      <span class="ml-1 muted">{{ $gettext('You can save without it.') }}</span>
    </template>
  </p>
</template>

<script setup lang="ts">
// Above the Save button of a route, a hut or a climbing site without access: a reminder, never a condition to save
import { ACCESS_PANEL_ID } from './AccessPanel.vue';

defineProps<{ linked: number }>();
defineEmits<{ show: [] }>();
</script>

<style scoped>
.muted {
  color: var(--app-text-muted);
}
</style>
