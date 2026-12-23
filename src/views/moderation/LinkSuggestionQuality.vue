<template>
  <modal-card ref="modal" wide @hide="emit('close')">
    <template #title>{{ $gettext('Quality of the suggestions') }}</template>

    <div v-if="error" class="notification is-danger" v-translate>The measures could not be loaded.</div>
    <div v-else-if="!stats" class="has-text-centered"><span class="button is-loading is-white" /></div>
    <template v-else>
      <h3 class="title is-5" v-translate>Rules</h3>
      <p class="mb-2 is-size-7 has-text-grey">
        {{
          $gettext(
            'The decisions of the last %{days} days. Precision: the suggestions applied as suggested, of those the moderators decided.',
            { days: stats.days }
          )
        }}
      </p>
      <div class="table-container mb-5">
        <table class="table is-narrow is-striped is-fullwidth is-size-7 rules">
          <thead>
            <tr>
              <th v-translate>Rule</th>
              <th class="has-text-right" v-translate>Open, high</th>
              <th class="has-text-right" v-translate>Open, to check</th>
              <th class="has-text-right" v-translate>Applied</th>
              <th class="has-text-right" v-translate>Corrected</th>
              <th class="has-text-right" v-translate>Dismissed</th>
              <th class="has-text-right" v-translate>Reverted</th>
              <th class="has-text-right" v-translate>Linked by contributors</th>
              <th class="has-text-right" v-translate>Precision</th>
              <th class="has-text-right" v-translate>Moderators</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="rule of stats.rules" :key="rule.rule">
              <td>
                <span class="code">{{ rule.rule }}</span>
                <span v-if="rule.automatic_ready" class="tag is-success is-light ml-1" v-translate>
                  ready for automatic links
                </span>
                <p class="rule-description">{{ ruleDescription(rule.rule, $gettext) }}</p>
              </td>
              <td class="has-text-right">{{ rule.open.high ?? 0 }}</td>
              <td class="has-text-right">{{ rule.open.check ?? 0 }}</td>
              <td class="has-text-right">{{ rule.decisions.applied ?? 0 }}</td>
              <td class="has-text-right">{{ rule.decisions.corrected ?? 0 }}</td>
              <td class="has-text-right">{{ rule.decisions.dismissed ?? 0 }}</td>
              <td class="has-text-right">{{ rule.reverted }}</td>
              <td class="has-text-right">{{ rule.decisions.linked_by_contributor ?? 0 }}</td>
              <td class="has-text-right precision">{{ precisionOf(rule.decisions) }}</td>
              <td class="has-text-right">{{ rule.moderators }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <h3 class="title is-5" v-translate>Names dismissed</h3>
      <p class="mb-2 is-size-7 has-text-grey" v-translate>
        The names the moderators dismissed, the most dismissed first. The job suggests a name often dismissed as "to
        check", then sets it aside. A choice here replaces the decisions; set aside removes its suggestions at once.
      </p>
      <p v-if="!stats.names.length" class="has-text-grey mb-4" v-translate>No name dismissed.</p>
      <div v-else class="table-container mb-5">
        <table class="table is-narrow is-striped is-fullwidth is-size-7 names">
          <thead>
            <tr>
              <th v-translate>Name</th>
              <th class="has-text-right" v-translate>Decisions</th>
              <th class="has-text-right" v-translate>Dismissed</th>
              <th v-translate>As decided</th>
              <th v-translate>Moderators' choice</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="name of stats.names" :key="name.key">
              <td>{{ name.key }}</td>
              <td class="has-text-right">{{ name.decisions }}</td>
              <td class="has-text-right">{{ name.dismissed }}</td>
              <td>{{ name.level ? levelLabels[name.level] : '' }}</td>
              <td>
                <div class="select is-small" :class="{ 'is-loading': busy.has(name.key) }">
                  <select
                    :value="name.override ?? ''"
                    :disabled="busy.has(name.key) || unconfirmed.has(name.key)"
                    :aria-label="$gettext('How « %{name} » is suggested', { name: name.key })"
                    @change="setName(name, ($event.target as HTMLSelectElement).value)"
                  >
                    <option value="">{{ $gettext('As decided') }}</option>
                    <option value="allow">{{ levelLabels.allow }}</option>
                    <option value="check">{{ levelLabels.check }}</option>
                    <option value="block">{{ levelLabels.block }}</option>
                  </select>
                </div>
                <!-- a choice that may have been saved: no other one until the names are read again, it would be made
                from a value maybe not saved -->
                <template v-if="unconfirmed.has(name.key)">
                  <span class="unconfirmed ml-1" v-translate>May have been saved</span>
                  <button
                    type="button"
                    class="button is-small ml-1"
                    :class="{ 'is-loading': rereading }"
                    :disabled="rereading"
                    @click="readAgain"
                    v-translate
                  >
                    Refresh
                  </button>
                </template>
                <span v-else-if="failed.has(name.key)" class="has-text-danger ml-1" v-translate>Not saved</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <h3 class="title is-5" v-translate>Runs</h3>
      <p v-if="!stats.runs.length" class="has-text-grey" v-translate>No run yet.</p>
      <div v-else class="table-container mb-5">
        <table class="table is-narrow is-fullwidth is-size-7 runs">
          <thead>
            <tr>
              <th v-translate>Started</th>
              <th v-translate>Kind</th>
              <th class="has-text-right" v-translate>Duration</th>
              <th class="has-text-right" v-translate>Texts</th>
              <th class="has-text-right" v-translate>Suggestions written</th>
              <th class="has-text-right" v-translate>Replaced</th>
            </tr>
          </thead>
          <tbody>
            <template v-for="run of stats.runs" :key="run.started_at">
              <tr>
                <td>{{ $dateUtils.toLocalizedString(run.started_at, 'lll') }}</td>
                <td>
                  {{ run.kind === 'full' ? $gettext('full') : $gettext('incremental') }}
                  <span v-if="run.error" class="tag is-danger ml-1" v-translate>failed</span>
                </td>
                <td class="has-text-right">{{ duration(run.duration) }}</td>
                <td class="has-text-right">{{ run.locales ?? '' }}</td>
                <td class="has-text-right">{{ run.added ?? '' }}</td>
                <td class="has-text-right">{{ run.removed ?? '' }}</td>
              </tr>
              <tr v-if="run.error">
                <td colspan="6">
                  <span class="code run-error">{{ run.error }}</span>
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>
    </template>

    <template #footer>
      <button class="button" @click="modal?.hide()" v-translate>Close</button>
    </template>
  </modal-card>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref, useTemplateRef } from 'vue';

import { mayHaveSaved, precision, ruleDescription } from './link-suggestions';

import c2c from '@/js/apis/c2c';
import type { LinkSuggestionNameAction, LinkSuggestionStats } from '@/js/apis/c2c/schemas';
import { useGlobalProperties } from '@/js/composables/global-properties';

type Name = LinkSuggestionStats['names'][number];

const props = defineProps<{
  // saves how a name is suggested, and returns what the API kept: the list does it, so that it loads again once the
  // name is saved (its suggestions removed or moved to "to check"), also when the dialog closed meanwhile
  saveName: (key: string, action: LinkSuggestionNameAction | null) => Promise<LinkSuggestionNameAction | null>;
}>();

const emit = defineEmits<{ close: [] }>();

const { $gettext } = useGlobalProperties();

const modal = useTemplateRef<{ show: () => void; hide: () => void }>('modal');
onMounted(() => modal.value?.show());

const stats = ref<LinkSuggestionStats | null>(null);
const error = ref(false);
// the names whose choice is being saved, or was not saved
const busy = reactive(new Set<string>());
const failed = reactive(new Set<string>());
// without an answer, nor the names read again: the choice shown may not be the one saved (with when it was left
// unanswered)
const unconfirmed = reactive(new Map<string, number>());

// orders the saves answered and the readings of the names started: a reading tells only what came before it
let clock = 0;
// when the reading shown was started: an older one answering later is not shown
let readingShown = 0;
// the readings pending, and the choices saved meanwhile, with when: they win over a reading started before
let reading = 0;
const savedMeanwhile = new Map<string, { saved: LinkSuggestionNameAction | null; at: number }>();

/** Shows the names read, unless a reading started later is already shown */
function showReading(data: LinkSuggestionStats, started: number) {
  if (started < readingShown) {
    return;
  }
  readingShown = started;
  stats.value = data;
  for (const [key, { saved, at }] of savedMeanwhile) {
    if (at > started) {
      setRow(key, saved);
    }
  }
  // the choices left unanswered before that reading, and not being saved again, are known now
  for (const [key, answered] of [...unconfirmed]) {
    if (answered < started && !busy.has(key)) {
      unconfirmed.delete(key);
    }
  }
}

const levelLabels = {
  allow: $gettext('allowed'),
  check: $gettext('to check'),
  block: $gettext('set aside'),
};

function readDone() {
  reading--;
  if (!reading) {
    savedMeanwhile.clear();
  }
}

reading++;
const firstReading = ++clock;
c2c.moderator.getLinkSuggestionStats().then(
  (response) => {
    showReading(response.data, firstReading);
    readDone();
  },
  () => {
    error.value = true;
    readDone();
  }
);

// the names read again on demand, after a choice left unanswered that the reading after it could not tell
const rereading = ref(false);
function readAgain() {
  reading++;
  const started = ++clock;
  rereading.value = true;
  c2c.moderator.getLinkSuggestionStats().then(
    (response) => {
      showReading(response.data, started);
      rereading.value = false;
      readDone();
    },
    () => {
      // still not known: the choice stays told so, to read again
      rereading.value = false;
      readDone();
    }
  );
}

function precisionOf(decisions: Record<string, number>) {
  const measured = precision(decisions);
  if (!measured) {
    return '';
  }
  return `${Math.round(measured.share * 100)} % (${measured.decided})`;
}

function duration(seconds: number | null) {
  if (seconds === null) {
    return '';
  }
  const minutes = Math.floor(seconds / 60);
  return minutes ? `${minutes} min ${Math.round(seconds % 60)} s` : `${Math.round(seconds)} s`;
}

/** Sets a choice on the row of a name as shown now (the names may have been read again since) */
function setRow(key: string, saved: LinkSuggestionNameAction | null) {
  const row = stats.value?.names.find((n) => n.key === key);
  if (row) {
    row.override = saved;
  }
}

function setName(name: Name, value: string) {
  const key = name.key;
  const action = (value || null) as LinkSuggestionNameAction | null;
  busy.add(key);
  failed.delete(key);
  props.saveName(key, action).then(
    (saved) => {
      busy.delete(key);
      unconfirmed.delete(key);
      setRow(key, saved);
      if (reading) {
        savedMeanwhile.set(key, { saved, at: ++clock });
      }
    },
    (error: unknown) => {
      if (!mayHaveSaved(error)) {
        busy.delete(key);
        // shown again, the select goes back to the choice saved
        failed.add(key);
        return;
      }
      // no answer: it may have been saved, even after the answer (a gateway timeout does not stop the API): only a
      // reading started after that answer tells it; the names as they are now, before another choice
      const answered = ++clock;
      reading++;
      const started = ++clock;
      const read = () => {
        busy.delete(key);
        readDone();
      };
      c2c.moderator.getLinkSuggestionStats().then(
        (response) => {
          // shown, or not: the later reading shown tells this choice too
          showReading(response.data, started);
          unconfirmed.delete(key);
          read();
        },
        () => {
          // unless a reading started since the answer is shown: it told this choice, and any earlier one
          if (answered > readingShown) {
            unconfirmed.set(key, answered);
          } else {
            unconfirmed.delete(key);
          }
          read();
        }
      );
    }
  );
}
</script>

<style scoped>
/* not an error: a choice whose saving is not known */
.unconfirmed {
  color: var(--app-text-muted);
}

/* what the rule finds, under its name: the column stays readable on a phone */
.rule-description {
  color: var(--app-text-muted);
  min-width: 14rem;
  max-width: 28rem;
}

.code {
  font-family: monospace;
}

.run-error {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
