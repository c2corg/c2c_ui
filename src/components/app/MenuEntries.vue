<template>
  <!-- the entries of the main menu, as the side menu of the site shows them -->
  <template v-for="item of items" :key="item.key">
    <!-- a plain link to another site (the forum), or when asked, so that the page is refreshed if you are already on
         it (Itinevert) -->
    <component
      :is="item.href || item.reload ? 'a' : 'router-link'"
      v-bind="
        item.href ? { href: item.href } : item.reload ? { href: $router.resolve(item.to!).href } : { to: item.to }
      "
    >
      <span
        class="menu-item is-ellipsed"
        :class="{
          'router-link-active': item.match.includes(String($route.name)),
          'is-touch': touch,
          'has-detail': item.detail,
        }"
      >
        <component :is="item.iconComponent" v-if="item.iconComponent" fixed-width />
        <fa-icon v-else :icon="item.icon!" fixed-width />
        <span class="menu-item-text">
          {{ item.label }}
          <span v-if="item.detail" class="menu-item-detail">{{ item.detail }}</span>
        </span>
        <span v-if="item.badge" class="tag is-danger is-rounded menu-badge" :title="$gettext('To handle')">{{
          item.badge
        }}</span>
      </span>
    </component>
  </template>
</template>

<script setup lang="ts">
import type { MainMenuItem } from '@/js/composables/main-menu';

defineOptions({ name: 'MenuEntries' });

defineProps<{
  items: MainMenuItem[];
  // taller rows, for a finger
  touch?: boolean;
}>();
</script>

<style scoped>
.menu-badge {
  margin-left: 0.4rem;
  height: 1.4em;
  padding: 0 0.5em;
  font-size: 0.7rem;
}

.menu-item {
  display: block;
  padding: 6px 10px;
  border-left: 5px solid var(--app-nav-background);
  color: var(--c2c-text);
}

.menu-item.is-touch {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 52px;
  padding: 8px 12px;
}

.menu-item:hover {
  background: var(--app-nav-hover);
  border-left: 5px solid var(--c2c-color-base-c2c-lighter);
}

.menu-item-text {
  margin-left: 0;
  font-size: 1.1rem;
}

/* the detail under the label, the icon in the middle of them. The gap: the space between the icon and the text of the
   other entries */
.menu-item.has-detail {
  display: flex;
  align-items: center;
  gap: 0.28em;

  > :first-child {
    flex: none;
  }

  .menu-item-text {
    min-width: 0;
    line-height: 1.2;
  }
}

/* too long for the menu (large text): it wraps, never cut */
.menu-item-detail {
  display: block;
  font-size: 0.75rem;
  white-space: normal;
}

/* on a phone, beside the label: the row stays as tall as the others. Under it when too long */
.menu-item.is-touch.has-detail {
  gap: 0.5rem;

  .menu-item-text {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    column-gap: 0.4em;
  }

  .menu-item-detail {
    font-size: 0.875rem;
  }
}

.menu-item.router-link-active {
  border-left: 5px solid var(--c2c-color-base-c2c);
  font-weight: bold;
}

/* the dark theme of the app (src/stores/app-settings.ts, App.vue): the white left border takes the color of the dark menu */
</style>
