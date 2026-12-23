<template>
  <!-- a figure that is not there: never a 0 -->
  <span class="missing-value" :title="$gettext('Not provided')">
    <span aria-hidden="true">–</span>
    <span class="is-sr-only">{{ $gettext('Not provided') }}</span>
  </span>
</template>

<style scoped>
.missing-value {
  color: var(--app-text-muted);
}
</style>
