<template>
  <li>
    <document-link :document="article" class="dashboard-link has-text-normal is-flex has-hover-background">
      <span class="dashboard-link-main">
        <document-title :document="article" class="document-title" />
      </span>
      <slot />
    </document-link>
  </li>
</template>

<script setup lang="ts">
defineProps({
  article: {
    type: Object,
    required: true,
  },
});
</script>

<style scoped>
.dashboard-link {
  .dashboard-link-main {
    flex-grow: 1;
    padding-left: 3px;
    padding-right: 3px;
  }

  /* a document already visited: its title in violet */
  &:visited .document-title {
    color: var(--c2c-visited-text);
  }
}
</style>
