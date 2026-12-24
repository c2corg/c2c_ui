<template>
  <form class="landing-search" @submit.prevent="search">
    <div class="landing-search-fields">
      <div class="landing-search-field">
        <!-- the input of input-address takes no id: a caption, not a label -->
        <span class="landing-search-caption">{{ $gettext('I leave from the town') }}</span>
        <input-address
          :key="townKey"
          :default-address="savedTown"
          :placeholder="$gettext('Enter a town')"
          :show-address-propositions="true"
          @update:props="selectTown"
        />
      </div>

      <!-- shown from the start, to tell the way the search goes: the town, then its hub -->
      <div class="landing-search-field">
        <label :for="`${id}-hub`">{{ $gettext('From the transport hub') }}</label>
        <span class="landing-search-hub">
          <hub-select
            :id="`${id}-hub`"
            v-model:origin="origin"
            :hubs="hubs"
            :hubs-loading="hubsLoading"
            :insee="insee"
            :hub-label="hubLabel"
            fullwidth
            @select-saved="selectSavedHub"
          />
          <span
            v-if="selectedHub && !selectedHub.cached"
            class="landing-search-new"
            tabindex="0"
            role="img"
            :title="notComputedTitle"
            :aria-label="notComputedTitle"
          >
            <fa-icon icon="clock" aria-hidden="true" />
          </span>
        </span>
      </div>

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

    <fieldset class="landing-search-activities">
      <legend>{{ $gettext('Activity') }}</legend>
      <div class="landing-activities">
        <button
          v-for="item of activities"
          :key="item"
          type="button"
          class="landing-activity"
          :class="{ 'is-selected': activity === item }"
          :aria-pressed="activity === item"
          @click="activity = item"
        >
          <icon-activity :activity="item" />
          <span>{{ $gettext(item, 'activities') }}</span>
        </button>
      </div>
    </fieldset>

    <fieldset class="landing-search-levels">
      <legend>{{ $gettext('My level') }}</legend>
      <div class="landing-levels">
        <button
          v-for="item of levels"
          :key="item"
          type="button"
          class="landing-level"
          :class="{ 'is-selected': level === item, 'is-dangerous': item === dangerousLevel }"
          :aria-pressed="level === item"
          @click="level = item"
        >
          <strong class="landing-level-title">{{ levelTitle(item) }}</strong>
          <span class="landing-level-summary">{{ summaryOf(item) }}</span>
        </button>
      </div>
    </fieldset>

    <div class="landing-search-actions">
      <button type="submit" class="button is-primary is-medium" :disabled="!origin || !date || searching">
        <fa-icon v-if="searching" icon="circle-notch" spin aria-hidden="true" />
        <fa-icon v-else icon="search" aria-hidden="true" />
        <span>{{ $gettext('See the reachable routes') }}</span>
      </button>
    </div>
    <p v-if="errorMessage" class="landing-search-error">{{ errorMessage }}</p>
  </form>
</template>

<script setup lang="ts">
import { ref, useId, watch } from 'vue';
import { useRouter } from 'vue-router';

import HubSelect from '@/components/itinevert/HubSelect.vue';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { useHubSearch } from '@/js/composables/hub-search';
import { ensureItinevertSearch } from '@/js/composables/itinevert-search';
import { buildListingQuery } from '@/js/itinevert-landing';
import {
  DANGEROUS_LEVEL,
  ITINEVERT_ACTIVITIES,
  ITINEVERT_LEVEL_IDS,
  type ItinevertActivity,
  type ItinevertLevelId,
  levelPreset,
} from '@/js/itinevert-levels';
import { toSearchQuery } from '@/js/itinevert-search';

const { $gettext } = useGlobalProperties();
const router = useRouter();
const id = `landing-search-${useId()}`;

const {
  today,
  maxDate,
  town,
  insee,
  date,
  hubs,
  origin,
  hubsLoading,
  errorMessage,
  selectedHub,
  notComputedTitle,
  hubLabel,
  errorMessageOf,
  loadHubs,
  selectTown,
  townKey,
  savedTown,
  selectSavedHub,
  rememberSelectedHub,
} = useHubSearch();

const activities = ITINEVERT_ACTIVITIES;
const levels = ITINEVERT_LEVEL_IDS;
const dangerousLevel = DANGEROUS_LEVEL;
const activity = ref<ItinevertActivity>('hiking');
// the level of the mockup chosen first
const level = ref<ItinevertLevelId>('family');
const searching = ref(false);

// whether each hub has its search of the new date in cache
watch(date, () => void loadHubs());

function levelTitle(levelId: ItinevertLevelId): string {
  switch (levelId) {
    case 'family':
      return $gettext('Beginner or family');
    case 'regular':
      return $gettext('Regular');
    case 'confirmed':
      return $gettext('Confirmed');
    case 'expert':
      return $gettext('Expert: exposed alpine terrain');
    default:
      return $gettext('I choose my filters');
  }
}

/** What a level filters, for the chosen activity */
function summaryOf(levelId: ItinevertLevelId): string {
  const preset = levelPreset(levelId, activity.value);
  const parts: string[] = [];
  if (preset.rating) {
    parts.push($gettext('%{min} to %{max}', { min: preset.rating.min, max: preset.rating.max }));
  }
  if (preset.heightDiffMax !== undefined) {
    parts.push($gettext('less than %{meters} m of height difference', { meters: String(preset.heightDiffMax) }));
  }
  if (preset.oneDay) {
    parts.push($gettext('one day at most'));
  }
  if (levelId === DANGEROUS_LEVEL) {
    parts.push($gettext('exposed passages where a fall can be fatal'));
  }
  return parts.length ? parts.join(' · ') : $gettext('No filter added');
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
    rememberSelectedHub();
    await router.push({ name: 'routes', query: buildListingQuery(searchQuery, level.value, activity.value) });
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

.landing-search-activities,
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

.landing-activities {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.landing-activity {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.25rem;
  min-width: 5.5rem;
  padding: 0.5rem 0.75rem;
  border: 2px solid var(--c2c-grey-light);
  border-radius: 0.5rem;
  background: var(--c2c-white);
  font: inherit;
  font-size: 0.85rem;
  cursor: pointer;

  &.is-selected {
    border-color: var(--c2c-primary);
    background: var(--c2c-primary-light);
    font-weight: bold;
  }
}

.landing-levels {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
  gap: 0.75rem;
}

.landing-level {
  font: inherit;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  min-height: 7rem;
  padding: 1rem;
  border: 2px solid var(--c2c-grey-light);
  border-radius: 0.5rem;
  background: var(--c2c-white);
  text-align: left;
  cursor: pointer;

  &.is-selected {
    border-color: var(--c2c-primary);
    background: var(--c2c-primary-light);
  }

  &.is-dangerous {
    border-color: color-mix(in srgb, var(--c2c-danger) 45%, white);
    color: color-mix(in srgb, var(--c2c-danger) 60%, black);

    /* a light background and dark text: white on this red is too pale to read */
    &.is-selected {
      border-color: var(--c2c-danger);
      background: color-mix(in srgb, var(--c2c-danger) 12%, white);
    }
  }
}

.landing-level-title {
  color: inherit;
  font-size: 1.1rem;
}

.landing-level-summary {
  font-size: 0.9rem;
}

.landing-search-hub {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 2.5rem;
}

.landing-search-new {
  color: var(--c2c-grey-dark);
  cursor: help;
}

.landing-search-actions {
  margin-top: 1.5rem;
}

.landing-search-error {
  margin-top: 0.5rem;
  color: var(--c2c-danger);
}
</style>
