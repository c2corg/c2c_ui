<template>
  <span class="hub-select">
    <span class="select" :class="{ 'is-fullwidth': fullwidth }">
      <select :id="id" :value="origin" :disabled="!hubs.length && !savedHubs.length" @change="choose">
        <option v-if="!origin" :value="null" disabled>
          {{
            hubsLoading
              ? $gettext('Looking for the transport hubs')
              : savedHubs.length
                ? $gettext('Choose a town or a hub')
                : $gettext('Choose a town first')
          }}
        </option>
        <!-- the hubs searched from before, in this browser: chosen without the town -->
        <optgroup v-if="savedFavourites.length" :label="$gettext('Favourite hubs')">
          <option v-for="hub of savedFavourites" :key="hub.id" :value="hub.id">{{ hub.name }}</option>
        </optgroup>
        <optgroup v-if="savedRecent.length" :label="$gettext('Recent hubs')">
          <option v-for="hub of savedRecent" :key="hub.id" :value="hub.id">{{ hub.name }}</option>
        </optgroup>
        <optgroup v-if="savedHubs.length && hubs.length" :label="$gettext('Hubs of the town')">
          <option v-for="hub of hubs" :key="hub.id" :value="hub.id">{{ hubLabel(hub) }}</option>
        </optgroup>
        <template v-else>
          <option v-for="hub of hubs" :key="hub.id" :value="hub.id">{{ hubLabel(hub) }}</option>
        </template>
      </select>
    </span>
    <fa-icon v-if="hubsLoading" icon="circle-notch" spin aria-hidden="true" />
    <button
      v-if="currentHub"
      type="button"
      class="hub-select-favourite"
      :class="{ 'is-favourite': isFavouriteHub(currentHub.id) }"
      :aria-label="isFavouriteHub(currentHub.id) ? $gettext('Remove from favourites') : $gettext('Add to favourites')"
      :title="isFavouriteHub(currentHub.id) ? $gettext('Remove from favourites') : $gettext('Add to favourites')"
      @click="toggleFavouriteHub(currentHub)"
    >
      <fa-icon :icon="isFavouriteHub(currentHub.id) ? 'star' : ['far', 'star']" aria-hidden="true" />
    </button>
  </span>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import type { Hub } from '@/js/itinevert-search';
import { isFavouriteHub, type SavedHub, toggleFavouriteHub, useRecentHubs } from '@/js/recent-hubs';

const props = defineProps<{
  id: string;
  origin: string | null;
  hubs: Hub[];
  hubsLoading: boolean;
  /** The town of the hubs: a hub is kept with it, to search from it again without the town */
  insee: string | null;
  hubLabel: (hub: Hub) => string;
  fullwidth?: boolean;
}>();

const emit = defineEmits<{
  'update:origin': [id: string];
  /** A hub searched from before, not one of the town: its town is to be read again */
  'select-saved': [hub: SavedHub];
}>();

const { recent, favourites } = useRecentHubs();

// a hub of the town is proposed with the others of the town only
const inTown = (hub: SavedHub) => props.hubs.some((other) => other.id === hub.id);
const savedFavourites = computed(() => favourites.value.filter((hub) => !inTown(hub)));
const savedRecent = computed(() =>
  recent.value.filter((hub) => !inTown(hub) && !favourites.value.some((favourite) => favourite.id === hub.id))
);
const savedHubs = computed(() => [...savedFavourites.value, ...savedRecent.value]);

// the hub chosen, as a hub to add to the favourites: one of the town, whose town is known
const currentHub = computed<SavedHub | null>(() => {
  const hub = props.hubs.find((other) => other.id === props.origin);
  return hub && props.insee ? { id: hub.id, name: hub.name, lon: hub.lon, lat: hub.lat, insee: props.insee } : null;
});

function choose(event: Event) {
  const id = (event.target as HTMLSelectElement).value;
  const saved = savedHubs.value.find((hub) => hub.id === id);
  if (saved) {
    emit('select-saved', saved);
  } else {
    emit('update:origin', id);
  }
}
</script>

<style scoped>
.hub-select {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex: 1;
  min-width: 0;
}

/* the whole width, whatever the names of the hubs: the field does not grow once the hubs of the town come */
.select.is-fullwidth {
  flex: 1;
  min-width: 0;

  select {
    width: 100%;
    text-overflow: ellipsis;
  }
}

.hub-select-favourite {
  border: none;
  background: none;
  cursor: pointer;
  padding: 0;
  color: var(--c2c-grey);
}

.hub-select-favourite.is-favourite {
  color: var(--c2c-secondary);
}
</style>
