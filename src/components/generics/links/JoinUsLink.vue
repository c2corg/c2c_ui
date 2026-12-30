<template>
  <!-- the link itself takes the class of the parent (a button): all of it can be clicked, not only its icon -->
  <a
    :href="
      'https://www.helloasso.com/associations/camptocamp-association/adhesions/adhesions-' +
      currentYear +
      '-camptocamp-association'
    "
    :title="$gettext('Join us')"
  >
    <slot />
  </a>
</template>

<script setup lang="ts">
import { useGlobalProperties } from '@/js/composables/global-properties';

const currentYear = useGlobalProperties().$dateUtils.toLocalizedString(new Date(), 'YYYY');
</script>
