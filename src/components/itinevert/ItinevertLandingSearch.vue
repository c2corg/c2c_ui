<template>
  <form class="landing-search" @submit.prevent="search">
    <div class="landing-search-fields">
      <div class="landing-search-field">
        <!-- the input of input-address takes no id: a caption, not a label -->
        <span class="landing-search-caption">{{ $gettext('From my town') }}</span>
        <input-address
          :placeholder="$gettext('Enter a town')"
          :show-address-propositions="true"
          @update:props="selectTown"
        />
      </div>

      <div v-if="hubs.length" class="landing-search-field">
        <label :for="`${id}-hub`">{{ $gettext('Leaving from') }}</label>
        <span v-if="hubs.length === 1" :id="`${id}-hub`" class="landing-search-single">{{ hubLabel(hubs[0]) }}</span>
        <span v-else class="select is-fullwidth">
          <select :id="`${id}-hub`" v-model="origin">
            <option v-for="hub of hubs" :key="hub.id" :value="hub.id">{{ hubLabel(hub) }}</option>
          </select>
        </span>
      </div>
      <p v-else-if="hubsLoading" class="landing-search-field landing-search-loading">
        <fa-icon icon="circle-notch" spin aria-hidden="true" /> {{ $gettext('Looking for the transport hubs') }}
      </p>

      <div class="landing-search-field">
        <label :for="`${id}-date`">{{ $gettext('On') }}</label>
        <input :id="`${id}-date`" v-model="date" type="date" class="input" :min="today" :max="maxDate" required />
        <span class="landing-search-note">
          {{
            $gettext('The public transport timetables are only known for the current season, about three months ahead.')
          }}
        </span>
      </div>
    </div>

    <fieldset class="landing-search-levels">
      <legend>{{ $gettext('My level') }}</legend>
      <div class="landing-levels">
        <button
          v-for="item of levels"
          :key="item.id"
          type="button"
          class="landing-level"
          :class="{ 'is-selected': level?.id === item.id, 'is-danger': item.id === 'expert' }"
          :aria-pressed="level?.id === item.id"
          @click="toggleLevel(item)"
        >
          <strong>{{ levelTitle(item.id) }}</strong>
          <span>{{ levelDescription(item.id) }}</span>
        </button>
      </div>
      <ul v-if="level" class="tags landing-presets">
        <li class="tag">
          {{ $gettext('Activities') }}:
          {{ level.activities.map((activity) => $gettext(activity, 'activities')).join(', ') }}
        </li>
        <li v-for="rating of level.ratings" :key="rating.key" class="tag">
          {{ $gettext(rating.field) }}: {{ rating.min }} - {{ rating.max }}
        </li>
        <li v-if="level.heightDiffMax !== undefined" class="tag">
          {{ $gettext('height_diff_up') }}: 0 - {{ level.heightDiffMax }} m
        </li>
      </ul>
    </fieldset>

    <div class="landing-search-actions">
      <button type="submit" class="button is-primary is-medium" :disabled="!origin || !date || searching">
        <fa-icon v-if="searching" icon="circle-notch" spin aria-hidden="true" />
        <span>{{ $gettext('Find routes') }}</span>
      </button>
    </div>
    <p v-if="errorMessage" class="landing-search-error">{{ errorMessage }}</p>
  </form>
</template>

<script setup lang="ts">
import { ref, useId } from 'vue';
import { useRouter } from 'vue-router';

import { useGlobalProperties } from '@/js/composables/global-properties';
import { useHubSearch } from '@/js/composables/hub-search';
import { ensureItinevertSearch } from '@/js/composables/itinevert-search';
import { buildListingQuery } from '@/js/itinevert-landing';
import { ITINEVERT_LEVELS, type ItinevertLevel, type ItinevertLevelId } from '@/js/itinevert-levels';
import { toSearchQuery } from '@/js/itinevert-search';

const { $gettext } = useGlobalProperties();
const router = useRouter();
const id = `landing-search-${useId()}`;

const { today, maxDate, town, date, hubs, origin, hubsLoading, errorMessage, hubLabel, errorMessageOf, selectTown } =
  useHubSearch();

const levels = ITINEVERT_LEVELS;
const level = ref<ItinevertLevel | undefined>();
const searching = ref(false);

function toggleLevel(item: ItinevertLevel) {
  level.value = level.value?.id === item.id ? undefined : item;
}

function levelTitle(levelId: ItinevertLevelId): string {
  switch (levelId) {
    case 'beginner':
      return $gettext('Beginner / family');
    case 'intermediate':
      return $gettext('Intermediate');
    case 'confirmed':
      return $gettext('Confirmed');
    default:
      return $gettext('Expert');
  }
}

function levelDescription(levelId: ItinevertLevelId): string {
  switch (levelId) {
    case 'beginner':
      return $gettext('Easy and short outings, with children too');
    case 'intermediate':
      return $gettext('Day outings, up to 1200 m of height difference');
    case 'confirmed':
      return $gettext('No limit of height difference, but no very technical terrain');
    default:
      return $gettext('Dangerous terrain: mountaineering, climbing and ski touring need experience and equipment');
  }
}

async function search() {
  if (!origin.value || !date.value) {
    return;
  }
  searching.value = true;
  errorMessage.value = null;
  const searchQuery = toSearchQuery({ origin: origin.value, date: date.value }, town.value);
  try {
    // computed before the listing reads it
    await ensureItinevertSearch(searchQuery);
    await router.push({ name: 'routes', query: buildListingQuery(searchQuery, level.value) });
  } catch (error) {
    errorMessage.value = errorMessageOf(error);
  } finally {
    searching.value = false;
  }
}
</script>

<style scoped>
@import '@/assets/css/media.css';

.landing-search-fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
  gap: 1rem;
  align-items: start;
}

.landing-search-field {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;

  label,
  legend,
  .landing-search-caption {
    font-weight: bold;
  }
}

.landing-search-note {
  color: var(--c2c-grey-dark);
  font-size: 0.85rem;
  font-style: italic;
}

.landing-search-loading {
  align-self: center;
}

.landing-search-levels {
  margin-top: 1.5rem;
  border: 0;
  padding: 0;
  min-width: 0;

  legend {
    font-weight: bold;
    margin-bottom: 0.5rem;
  }
}

.landing-levels {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 0.75rem;
}

@media screen and (--c2c-max-tablet) {
  .landing-levels {
    grid-template-columns: 1fr 1fr;
  }
}

@media screen and (--c2c-phone) {
  .landing-levels {
    grid-template-columns: 1fr;
  }
}

.landing-level {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  padding: 0.75rem;
  text-align: left;
  background: var(--app-surface);
  border: 2px solid var(--c2c-grey-light);
  border-radius: 6px;
  cursor: pointer;

  span {
    font-size: 0.85rem;
  }

  &:hover,
  &:focus-visible {
    border-color: var(--c2c-primary);
  }

  &.is-selected {
    border-color: var(--c2c-primary);
    background: var(--c2c-primary-light);
  }

  &.is-danger.is-selected {
    border-color: var(--c2c-danger);
  }
}

.landing-presets {
  margin-top: 0.75rem;
}

.landing-search-actions {
  margin-top: 1.5rem;
}

.landing-search-error {
  margin-top: 0.5rem;
  color: var(--c2c-danger);
}
</style>
