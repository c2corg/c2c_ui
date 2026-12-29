<template>
  <form class="landing-search" :aria-labelledby="`${id}-title`" @submit.prevent="search">
    <h2 :id="`${id}-title`" class="landing-search-title">{{ $gettext('Which routes can I reach from home?') }}</h2>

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
          <icon-activity :activity="item" class="landing-activity-icon" />
          <span class="landing-activity-label">{{ $gettext(item, 'activities') }}</span>
        </button>
      </div>
    </fieldset>

    <fieldset v-if="withLevels" class="landing-search-levels">
      <legend>{{ $gettext('My level') }}</legend>
      <div class="landing-levels">
        <button
          v-for="item of levels"
          :key="item"
          type="button"
          class="landing-level"
          :class="[`is-${item}`, { 'is-selected': level === item, 'is-dangerous': item === dangerousLevel }]"
          :aria-pressed="level === item"
          @click="level = item"
        >
          <strong class="landing-level-title">{{ levelTitle(item) }}</strong>
          <span class="landing-level-text">{{ levelText(item) }}</span>
          <span class="landing-level-filters">{{ filtersOf(item) }}</span>
        </button>
      </div>
    </fieldset>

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
      </div>
      <div class="landing-search-actions">
        <button
          type="submit"
          class="button is-primary"
          :class="{ 'is-loading': searching }"
          :disabled="!origin || !date || searching"
        >
          <fa-icon icon="search" aria-hidden="true" />
          <span class="ml-1">{{ $gettext('See the reachable routes') }}</span>
        </button>
      </div>
    </div>
    <p class="landing-search-note">
      {{ $gettext('The public transport timetables are only known for the current season, about three months ahead.') }}
    </p>
    <p v-if="errorMessage" class="landing-search-error">{{ errorMessage }}</p>
  </form>
</template>

<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue';
import { useRouter } from 'vue-router';

import HubSelect from '@/components/itinevert/HubSelect.vue';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { useHubSearch } from '@/js/composables/hub-search';
import { ensureItinevertSearch } from '@/js/composables/itinevert-search';
import { buildListingQuery } from '@/js/itinevert-landing';
import {
  DANGEROUS_LEVEL,
  ITINEVERT_ACTIVITIES,
  hasLevels,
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
// paragliding and slacklining have no rating on their routes: only the activity filters
const withLevels = computed(() => hasLevels(activity.value));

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
      return $gettext('Expert');
    default:
      return $gettext('I choose my filters');
  }
}

/** What a level is for, whatever the activity */
function levelText(levelId: ItinevertLevelId): string {
  switch (levelId) {
    case 'family':
      return $gettext('Easy and short, one day at most.');
    case 'regular':
      return $gettext('Sustained outings on good terrain.');
    case 'confirmed':
      return $gettext('Varied terrain, long days.');
    case 'expert':
      return $gettext('Exposed terrain, where a fall can be fatal.');
    default:
      return $gettext('Only the activity: you set the rest.');
  }
}

/** What a level filters, for the chosen activity */
function filtersOf(levelId: ItinevertLevelId): string {
  const preset = levelPreset(levelId, activity.value);
  const parts: string[] = [];
  if (preset.rating) {
    parts.push($gettext('%{min} to %{max}', { min: preset.rating.min, max: preset.rating.max }));
  }
  if (preset.heightDiffMax !== undefined) {
    parts.push($gettext('< %{meters} m', { meters: String(preset.heightDiffMax) }));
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
    await router.push({
      name: 'routes',
      query: buildListingQuery(searchQuery, withLevels.value ? level.value : 'custom', activity.value),
    });
  } catch (error) {
    errorMessage.value = errorMessageOf(error);
  } finally {
    searching.value = false;
  }
}
</script>

<style scoped>
@import '@/assets/css/media.css';

/* a box of its own, as in the mockup: activity, level, then where and when */
.landing-search {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
  padding: 1.5rem;
  border-radius: var(--c2c-radius);
  background: var(--app-surface);
  box-shadow: 0 1px 3px rgb(0 0 0 / 12%);
  container-type: inline-size;
}

.landing-search-title {
  margin: 0;
  font-size: 1.5rem;
  font-weight: 600;
}

.landing-search-activities,
.landing-search-levels {
  margin: 0;
  border: 0;
  padding: 0;
  min-width: 0;

  legend {
    font-weight: bold;
    margin-bottom: 0.5rem;
  }
}

/* the round icons of the activity filter of the topoguide */
.landing-activities {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 0;
}

.landing-activity {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.25rem;
  width: 5.75rem;
  padding: 0;
  border: 0;
  background: none;
  color: var(--c2c-grey-dark);
  font: inherit;
  font-size: 0.8rem;
  line-height: 1.2;
  text-align: center;
  cursor: pointer;

  &:hover .landing-activity-icon {
    box-shadow: 2px 2px 6px var(--c2c-grey-darker);
  }

  &.is-selected {
    color: var(--c2c-primary);
    font-weight: bold;
  }
}

.landing-activity-icon {
  font-size: 40px;
  border-radius: 100%;
  background: var(--c2c-white);
  box-shadow: 2px 2px 4px var(--c2c-grey);
}

.landing-activity-label {
  color: var(--c2c-text);
}

/* the round icons draw no edge on a dark surface: a thin outline instead */
@media screen {
  html[data-theme='dark'] .landing-activity-icon {
    box-shadow: 0 0 0 1px var(--app-dark-border);
  }
}

/* the cards of the levels: all of the same size, the title, what it is for, then its filters at the bottom */
.landing-levels {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  grid-auto-rows: 1fr;
  gap: 0.75rem;

  /* from the width of the box, not of the window (media.css) */
  @container (min-width: 36rem) {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  @container (min-width: 56rem) {
    grid-template-columns: repeat(5, minmax(0, 1fr));
  }
}

/* each level its colour of the site: on its title, and on the card selected */
.landing-level {
  --level-color: var(--c2c-grey);

  font: inherit;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding: 0.85rem 1rem;
  border: 2px solid var(--c2c-grey-lighter);
  border-radius: var(--c2c-radius);
  background: var(--app-surface);
  color: var(--c2c-text);
  line-height: 1.3;
  text-align: left;
  cursor: pointer;
  transition:
    border-color 0.15s,
    background-color 0.15s;

  &.is-family {
    --level-color: var(--c2c-green);
  }
  &.is-regular {
    --level-color: var(--c2c-primary);
  }
  &.is-confirmed {
    --level-color: var(--c2c-secondary);
  }
  &.is-expert {
    --level-color: var(--c2c-black);
  }

  &:hover {
    border-color: color-mix(in srgb, var(--level-color) 45%, transparent);
  }

  &.is-selected {
    border-color: var(--level-color);
    background: color-mix(in srgb, var(--level-color) 10%, var(--app-surface));
  }
}

/* black on the dark surface: the colour of the text instead */
@media screen {
  html[data-theme='dark'] .landing-level.is-expert {
    --level-color: var(--c2c-text);
  }
}

/* darker than the colour itself: the orange and the green are too pale for a text on white */
.landing-level-title {
  color: color-mix(in srgb, var(--level-color) 80%, black);
  font-size: 1.05rem;
}

@media screen {
  html[data-theme='dark'] .landing-level-title {
    color: color-mix(in srgb, var(--level-color) 80%, white);
  }
}

.landing-level-text {
  font-size: 0.85rem;
}

.landing-level-filters {
  margin-top: auto;
  padding-top: 0.25rem;
  font-size: 0.8rem;
  font-weight: 600;
}

/* the town, the hub, the date and the button on one row */
.landing-search-fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr));
  gap: 1rem;
  align-items: end;
}

.landing-search-field {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  min-width: 0;

  label,
  .landing-search-caption {
    font-weight: bold;
  }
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

/* the button of the site, its own size, at the height of the fields */
.landing-search-actions {
  display: flex;
  align-items: flex-end;
}

.landing-search-note {
  margin-top: -0.75rem;
  color: var(--c2c-grey-dark);
  font-size: 0.85rem;
  font-style: italic;
}

.landing-search-error {
  color: var(--c2c-danger);
}
</style>
