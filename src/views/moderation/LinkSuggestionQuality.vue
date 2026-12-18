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
                    :disabled="busy.has(name.key)"
                    :aria-label="$gettext('How « %{name} » is suggested', { name: name.key })"
                    @change="setName(name, ($event.target as HTMLSelectElement).value)"
                  >
                    <option value="">{{ $gettext('As decided') }}</option>
                    <option value="allow">{{ levelLabels.allow }}</option>
                    <option value="check">{{ levelLabels.check }}</option>
                    <option value="block">{{ levelLabels.block }}</option>
                  </select>
                </div>
                <!-- a choice that may have been saved stays told so, even when another one is refused after it -->
                <span v-if="unconfirmed.has(name.key)" class="unconfirmed ml-1" v-translate>May have been saved</span>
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

import { mayHaveSaved, precision } from './link-suggestions';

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
// without an answer, nor the names read again: the choice shown may not be the one saved
const unconfirmed = reactive(new Set<string>());

const levelLabels = {
  allow: $gettext('allowed'),
  check: $gettext('to check'),
  block: $gettext('set aside'),
};

c2c.moderator.getLinkSuggestionStats().then(
  (response) => {
    stats.value = response.data;
  },
  () => {
    error.value = true;
  }
);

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

// the choices saved while the names were read again: that reading may be older, they win over it
let rereading = 0;
// the readings started, and the last one shown: an older one answering later is not shown
let readings = 0;
let readingShown = 0;
const savedMeanwhile = new Map<string, LinkSuggestionNameAction | null>();

/** Sets what the API kept on the row of a name as shown now (the names may have been read again since) */
function setOverride(key: string, saved: LinkSuggestionNameAction | null) {
  const row = stats.value?.names.find((n) => n.key === key);
  if (row) {
    row.override = saved;
  }
  if (rereading) {
    savedMeanwhile.set(key, saved);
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
      setOverride(key, saved);
    },
    (error: unknown) => {
      if (!mayHaveSaved(error)) {
        busy.delete(key);
        // shown again, the select goes back to the choice saved
        failed.add(key);
        return;
      }
      // no answer: it may have been saved; the names as they are now, before another choice
      rereading++;
      const reading = ++readings;
      const read = () => {
        busy.delete(key);
        rereading--;
        if (!rereading) {
          savedMeanwhile.clear();
        }
      };
      c2c.moderator.getLinkSuggestionStats().then(
        (response) => {
          if (reading < readingShown) {
            // a later reading, already shown, tells this choice too
            unconfirmed.delete(key);
            read();
            return;
          }
          readingShown = reading;
          stats.value = response.data;
          for (const [other, saved] of savedMeanwhile) {
            setOverride(other, saved);
          }
          // a whole reading: every choice not being saved again now is known
          for (const other of [...unconfirmed]) {
            if (other === key || !busy.has(other)) {
              unconfirmed.delete(other);
            }
          }
          read();
        },
        () => {
          unconfirmed.add(key);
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

.code {
  font-family: monospace;
}

.run-error {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
