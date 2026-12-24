<template>
  <!-- where to go from the outings of the winter: apart from the filters of the list -->
  <nav class="snow-links-bar" :aria-label="$filters.uppercaseFirstLetter($gettext('conditions'))">
    <!-- the Nivo page of the former metaskirando site -->
    <router-link :to="{ name: 'snow-stations' }" class="snow-link" data-test="link-snow-stations">
      <fa-icon icon="chart-line" class="snow-link-icon" />
      <span>{{ $gettext('Automatic snow stations') }}</span>
    </router-link>
    <!-- the avalanche danger and the snow of all the regions, as a table -->
    <router-link :to="{ name: 'conditions' }" class="snow-link" data-test="link-conditions">
      <fa-icon icon="snowflake" class="snow-link-icon" />
      <span>{{ $filters.uppercaseFirstLetter($gettext('conditions')) }}</span>
    </router-link>
    <!-- and the avalanche bulletins on the map of Yeti -->
    <router-link
      :to="{ name: 'yeti', query: { overlays: 'bulletins,data-avalanche' } }"
      class="snow-link"
      data-test="link-bulletins-map"
    >
      <fa-icon icon="map" class="snow-link-icon" />
      <span>{{ $gettext('Avalanche bulletins') }}</span>
    </router-link>
  </nav>
</template>

<style scoped>
@import '@/assets/css/media.css';

.snow-links-bar {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  margin-bottom: var(--c2c-size-6);
  background: var(--app-bar);
  color: var(--c2c-text);
  border: 1px solid var(--app-border);
  border-radius: 8px;
  overflow: hidden;
}

.snow-link {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 0.5rem;
  min-height: 3rem;
  padding: 0.5rem;
  color: var(--c2c-text);
  font-weight: 600;
  line-height: 1.2;
  text-align: center;

  & + & {
    border-left: 1px solid var(--app-border);
  }

  &:hover {
    color: var(--c2c-text);
    background: var(--app-hover);
  }

  /* inside the tile: the bar clips what is around it */
  &:focus-visible {
    outline-offset: -2px;
  }
}

.snow-link-icon {
  color: var(--c2c-primary-text);
  font-size: 1.25rem;
}

/* on a phone, three tiles of the same width: the icon over its label */
@media screen and (--c2c-mobile) {
  .snow-link {
    flex-direction: column;
    justify-content: flex-start;
    gap: 0.35rem;
    padding: 0.6rem 0.25rem;
    font-size: 0.75rem;
  }
}
</style>
