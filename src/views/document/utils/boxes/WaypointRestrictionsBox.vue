<template>
  <!-- what an official source says of a paragliding take-off or landing today (c2corg/v6_api#2806): harvested every
       night by the API, read-only, only for the waypoints whose url is the page of an FFVL site -->
  <div v-if="shown.length" class="box waypoint-restrictions-box">
    <section v-for="restriction of shown" :key="restriction.source" class="restriction">
      <div class="restriction-header">
        <h2 class="title is-5 mb-0">{{ $gettext('FFVL information') }}</h2>
        <span v-if="restriction.status" class="tag" :class="statusClass(restriction)">
          {{ statusLabel(restriction.status) }}
        </span>
      </div>

      <div v-if="hasText(restriction.alert)" class="notification is-danger is-light restriction-alert">
        <fa-icon icon="triangle-exclamation" class="mr-1" />
        <span class="restriction-text">{{ restriction.alert }}</span>
      </div>
      <!-- a long text (the rules of a whole ski area) shows its first lines, and the rest on demand: the page goes on
           below it -->
      <div v-for="field of fieldsOf(restriction)" :key="field.key" class="restriction-field">
        <p class="has-text-weight-bold">{{ field.label }}</p>
        <p :id="field.id" class="restriction-text" :class="{ 'is-folded': folded(field) }">{{ shownText(field) }}</p>
        <button
          v-if="field.long"
          type="button"
          class="button is-small is-text restriction-more"
          :aria-expanded="unfolded.has(field.id)"
          :aria-controls="field.id"
          @click="toggle(field.id)"
        >
          {{ unfolded.has(field.id) ? $gettext('Show less') : $gettext('Show more') }}
        </button>
      </div>

      <p class="restriction-source is-size-7 has-text-grey">
        <a :href="siteUrl(restriction)" target="_blank" rel="noopener">{{ $gettext('Page of the site on ffvl.fr') }}</a>
        <template v-if="restriction.source_updated_at">
          &bull;
          {{
            $gettext('updated by the FFVL on %{date}', {
              date: $dateUtils.toLocalizedString(restriction.source_updated_at, 'LL'),
            })
          }}
        </template>
      </p>
      <p class="is-size-7 has-text-grey">
        {{ $gettext('As published by the FFVL (in French). Check the rules of the site before flying.') }}
      </p>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive } from 'vue';

import type { WaypointRestriction } from '@/js/apis/c2c/schemas';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { documentProperty } from '@/js/properties';

const props = defineProps({ ...documentProperty });

const { $gettext } = useGlobalProperties();

// the FFVL is the only source for now: another one would need its own title and link
const shown = computed(() =>
  (props.document.restrictions ?? []).filter((restriction) => restriction.source === 'ffvl')
);

// the statuses of the FFVL open data (terrains.json, December 2026), from open to forbidden; another one is shown as
// the FFVL writes it
// the words of the FFVL: a site is 'active' (actif), not 'open'
// $gettext('Active') $gettext('Active, authorisation always required') $gettext('Forbidden without authorisation')
// $gettext('Forbidden') $gettext('Temporarily closed')
// a Map, so that a status such as 'constructor' is not found on the prototype of an object
const STATUSES = new Map<string, { label: string; level: 'success' | 'warning' | 'danger' }>([
  ['actif', { label: 'Active', level: 'success' }],
  ['actif_autorisation_systematique_requise', { label: 'Active, authorisation always required', level: 'warning' }],
  ['interdit_sauf_autorisation', { label: 'Forbidden without authorisation', level: 'danger' }],
  ['interdit', { label: 'Forbidden', level: 'danger' }],
  ['non_praticable_temporaire', { label: 'Temporarily closed', level: 'danger' }],
]);
const statusLabel = (status: string) => {
  const known = STATUSES.get(status);
  return known ? $gettext(known.label) : status;
};
// an active site with restrictions is active, but one reads them before flying: orange, as an authorisation to ask
const statusClass = (restriction: WaypointRestriction) => {
  const known = STATUSES.get(restriction.status as string);
  if (!known) return 'is-light';
  if (known.level === 'success' && hasText(restriction.restrictions)) return 'is-warning';
  return `is-${known.level}`;
};

// a text made only of spaces or line breaks is no text
const hasText = (text: string | null | undefined) => !!text?.trim();

// many sites of the FFVL say there is nothing to say ('RAS', 'néant'): no section for those
const NOTHING = /^\s*(r\.?\s*a\.?\s*s\.?|rien à signaler|néant|aucune?|non|sans objet)\s*$/i;
const meaningful = (text: string | null | undefined) => hasText(text) && !NOTHING.test(text as string);

// the lines of a text, as the FFVL writes them (\r\n), without its blank lines: those only part its paragraphs
const fullLines = (text: string) =>
  text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

// Long: more full lines than the folded text shows (FOLDED_LINES, in the CSS too), or as many characters as fill them
// on a phone. A folded text shows its first full lines, its blank lines left out; its button shows the whole text
const FOLDED_LINES = 4;
const LONG_CHARACTERS = 280;
const isLong = (text: string) => fullLines(text).length > FOLDED_LINES || text.trim().length > LONG_CHARACTERS;

// the restrictions and the warnings, those that say something
const fieldsOf = (restriction: WaypointRestriction) =>
  [
    { key: 'restrictions', label: $gettext('Restrictions'), text: restriction.restrictions, shown: hasText },
    { key: 'warnings', label: $gettext('Warnings'), text: restriction.warnings, shown: meaningful },
  ]
    .filter((field) => field.shown(field.text))
    .map(({ key, label, text }) => ({
      key,
      label,
      text: text as string,
      foldedText: fullLines(text as string).join('\n'),
      long: isLong(text as string),
      // the id of the text, for the button that unfolds it
      id: `restriction-${restriction.source}-${key}`,
    }));

// the texts unfolded by their button
const unfolded = reactive(new Set<string>());
const folded = (field: { id: string; long: boolean }) => field.long && !unfolded.has(field.id);
const shownText = (field: { id: string; long: boolean; text: string; foldedText: string }) =>
  folded(field) ? field.foldedText : field.text;
function toggle(id: string) {
  if (unfolded.has(id)) unfolded.delete(id);
  else unfolded.add(id);
}

// the page of the site, from its id (the url of the waypoint may be another address of the same site)
const siteUrl = (restriction: WaypointRestriction) =>
  `https://federation.ffvl.fr/sites_pratique/voir/${encodeURIComponent(restriction.source_ref)}`;
</script>

<style scoped>
.restriction + .restriction {
  margin-top: 1rem;
}

.restriction-header {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
  margin-bottom: 0.75rem;
}

.restriction-alert {
  padding: 0.75rem 1rem;
}

.restriction-field {
  margin-bottom: 0.75rem;
}

/* the texts of the FFVL keep their lines */
.restriction-text {
  white-space: pre-line;
  overflow-wrap: anywhere;
}

/* its first lines (FOLDED_LINES) */
.restriction-text.is-folded {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 4;
  line-clamp: 4;
}

.restriction-more {
  height: auto;
  padding: 0;
  margin-top: 0.25rem;
  color: var(--c2c-link-text, inherit);
  text-decoration: none;
}

.restriction-source {
  margin-bottom: 0.25rem;
}
</style>
