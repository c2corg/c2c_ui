<template>
  <div class="box link-suggestion-box">
    <!-- closed at first: the text and how many changes are left; a click opens it (not on the link to the text) -->
    <div class="box-header" @click="toggleOpen">
      <p :id="`${boxId}-title`" class="box-title">
        <icon-document :document-type="letterToDocumentType[document.document_type ?? '']" fixed-width />
        <router-link :to="documentRoute(document.document_type ?? '', document.document_id, locale.lang)">
          {{ titleOf(document) }}
        </router-link>
        <span class="tag is-light ml-1">{{ locale.lang }}</span>
        <span v-if="area" class="tag is-light ml-1">{{ area }}</span>
      </p>
      <!-- named by the text it opens too: a list of boxes reads "3 suggestions" for each -->
      <button
        type="button"
        class="button is-small is-ghost box-toggle"
        :aria-expanded="open"
        :aria-labelledby="`${boxId}-title ${boxId}-count`"
      >
        <span :id="`${boxId}-count`" class="box-count-label">
          <span v-if="suggestions.length" class="box-count">
            {{ $ngettext('%{n} suggestion', '%{n} suggestions', suggestions.length, { n: suggestions.length }) }}
          </span>
          <span v-else class="box-count has-text-grey" v-translate>All handled</span>
          <span v-if="highOnes.length" class="tag is-success is-light ml-1">
            {{ $ngettext('%{n} high', '%{n} high', highOnes.length, { n: highOnes.length }) }}
          </span>
          <span v-if="drafts.size" class="tag is-warning ml-1">
            {{ $ngettext('%{n} not saved', '%{n} not saved', drafts.size, { n: drafts.size }) }}
          </span>
        </span>
        <fa-icon :icon="open ? 'angle-up' : 'angle-down'" class="ml-2" />
      </button>
    </div>

    <div v-if="open" class="box-body mt-2">
      <!-- after a conflict, or a change without an answer (it may have been made): its suggestions as they are now -->
      <div v-if="conflict || unconfirmed" class="notification is-warning is-light py-2">
        <span v-if="conflict" v-translate>The text changed since the list was loaded.</span>
        <span v-else v-translate>No answer from the server: the change may have been made.</span>
        <button class="button is-small ml-2" :disabled="busy" @click="reload" v-translate>Load it again</button>
      </div>
      <!-- loaded again here: the list and the place in it stay -->
      <div v-else-if="failed || textsFailed" class="notification is-danger is-light py-2">
        <span v-if="failed" v-translate>The change failed.</span>
        <span v-else v-translate>The text could not be loaded.</span>
        <button class="button is-small ml-2" :disabled="busy" @click="reload" v-translate>Load it again</button>
      </div>

      <div
        v-for="suggestion of suggestions"
        :key="suggestion.id"
        class="suggestion-line"
        :class="{ 'is-draft': drafts.has(suggestion.id) }"
      >
        <p class="excerpt is-size-7">
          <span class="field-name">{{ fieldLabel(placeOf(suggestion)?.field ?? suggestion.field) }}</span>
          <link-suggestion-excerpt :parts="partsOf(suggestion)" />
          <button
            v-if="canExpand(suggestion)"
            class="button is-ghost is-small more-context"
            :class="{ 'is-loading': texts?.loading && expanded.has(suggestion.id) }"
            @click="toggle(suggestion)"
          >
            {{ expanded.has(suggestion.id) ? $gettext('less') : $gettext('more context') }}
          </button>
        </p>

        <p class="mt-1">
          <span class="tag" :class="suggestion.level === 'high' ? 'is-success is-light' : 'is-warning is-light'">
            {{ suggestion.level === 'high' ? $gettext('high') : $gettext('to check') }}
          </span>
          <template v-if="suggestion.action === 'add'">
            → <link-suggestion-target :document="suggestion.target" />
            <span v-for="reason of reasonsOf(suggestion)" :key="reason" class="tag is-light ml-1">{{ reason }}</span>
          </template>
          <template v-else-if="suggestion.action === 'remove'">
            <span class="ml-1" v-translate>Linked again:</span>
            <link-suggestion-target :document="suggestion.target" />
            <span class="tag is-light ml-1" v-translate>the first link is kept</span>
          </template>
          <template v-else>
            <span class="ml-1" v-translate>Links to</span>
            <link-suggestion-target v-if="suggestion.current_target" :document="suggestion.current_target" />
            <span class="ml-1" v-translate>its words name</span>
            <link-suggestion-target :document="suggestion.target" />
          </template>
        </p>

        <details
          v-if="suggestion.action === 'add' && suggestion.mentions.length"
          class="mt-1 is-size-7"
          @toggle="loadTexts"
        >
          <summary>
            {{
              $ngettext(
                'Also mentioned %{n} more time: link it there instead',
                'Also mentioned %{n} more times: link one of them instead',
                suggestion.mentions.length
              )
            }}
          </summary>
          <p v-if="texts?.loading" class="has-text-grey" v-translate>Loading...</p>
          <div v-for="([field, start, end], i) of suggestion.mentions" :key="i" class="mention">
            <p class="excerpt">
              <span class="field-name">{{ fieldLabel(field) }}</span>
              <link-suggestion-excerpt v-if="hasText(field)" :parts="mentionParts(field, start, end)" />
            </p>
            <button
              class="button is-small"
              :disabled="locked || suggestion.stale || !hasText(field) || drafts.has(suggestion.id)"
              @click="mark({ id: suggestion.id, field, start, end })"
              v-translate
            >
              Link here instead
            </button>
            <button
              class="button is-small"
              :disabled="locked || suggestion.stale || !hasText(field) || drafts.has(suggestion.id)"
              :title="$gettext('Other words or another document, linked here')"
              @click="correct(suggestion, [field, start, end])"
              v-translate
            >
              Correct
            </button>
          </div>
        </details>

        <p v-if="suggestion.stale" class="has-text-grey is-size-7 mt-1" v-translate>
          The text changed: the next run updates this suggestion (within 10 minutes).
        </p>

        <!-- marked: written with the others of the text when saved, cancelled before that without a trace -->
        <p v-if="drafts.has(suggestion.id)" class="draft-state mt-2">
          <span class="is-size-7">{{ draftLabel(suggestion) }}</span>
          <button class="button is-small ml-2" :disabled="busy" @click="drafts.delete(suggestion.id)" v-translate>
            Cancel
          </button>
        </p>
        <div v-else class="buttons are-small mt-2">
          <button class="button is-primary" :disabled="locked || suggestion.stale" @click="mark({ id: suggestion.id })">
            {{ applyLabel(suggestion) }}
          </button>
          <button
            v-if="suggestion.action === 'add'"
            class="button"
            :disabled="locked || suggestion.stale"
            @click="correct(suggestion)"
            v-translate
          >
            Correct
          </button>
          <!-- opened by a click too (keyboard); closed when the focus leaves it -->
          <div
            class="dropdown is-hoverable"
            :class="{ 'is-active': dismissing === suggestion.id }"
            @focusout="closeDismiss"
            @keydown.esc="dismissing = null"
          >
            <div class="dropdown-trigger">
              <button
                class="button is-small"
                :disabled="locked"
                aria-haspopup="true"
                :aria-expanded="dismissing === suggestion.id"
                @click="dismissing = dismissing === suggestion.id ? null : suggestion.id"
              >
                <span v-translate>Dismiss</span>
                <fa-icon icon="angle-down" class="ml-1" />
              </button>
            </div>
            <div v-if="!locked" class="dropdown-menu" role="menu">
              <div class="dropdown-content">
                <button
                  v-for="reason of LINK_SUGGESTION_DISMISS_REASONS"
                  :key="reason"
                  type="button"
                  class="dropdown-item"
                  @click="markDismissed(suggestion, reason)"
                >
                  {{ dismissLabel(reason) }}
                </button>
                <button type="button" class="dropdown-item" @click="markDismissed(suggestion)" v-translate>
                  Without a reason
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div v-for="item of done" :key="item.suggestion.id" class="suggestion-line is-done is-size-7">
        <span class="has-text-weight-semibold">{{ item.words }}</span>
        <template v-if="item.outcome === 'dismissed'">
          · <span class="has-text-grey">{{ $gettext('Dismissed') }}</span>
        </template>
        <template v-else>
          → <link-suggestion-target :document="item.target" /> ·
          {{ item.outcome === 'corrected' ? $gettext('Corrected') : $gettext('Done') }}
          <diff-link
            v-if="item.versions"
            :document-type="letterToDocumentType[document.document_type ?? '']"
            :id="document.document_id"
            :lang="locale.lang"
            :version-from="item.versions.from ?? 'prev'"
            :version-to="item.versions.to ?? 'next'"
          >
            {{ $gettext('see the change') }}
          </diff-link>
        </template>
        <!-- the moderator's own decision: taken back (a link: a new version, while the text is the one written) -->
        <button
          v-if="canUndo(item)"
          class="button is-small ml-2 undo"
          :disabled="locked || drafts.size > 0 || item.refused"
          :title="drafts.size ? $gettext('Save or discard the changes first') : undefined"
          @click="undo(item)"
          v-translate
        >
          Undo
        </button>
        <span v-if="item.refused" class="has-text-grey ml-1">
          {{ $gettext('The text changed since: undo it from its history.') }}
          <router-link
            :to="{
              name: letterToDocumentType[document.document_type ?? ''] + '-history',
              params: { id: document.document_id, lang: locale.lang },
            }"
            v-translate
          >
            History
          </router-link>
        </span>
      </div>

      <div v-if="suggestions.length" class="buttons are-small mt-3">
        <!-- the suggestions left "to check" (or stale) are marked one by one -->
        <button v-if="highLeft.length" class="button" :disabled="locked" @click="markHigh">
          {{
            $ngettext('Choose the high suggestion', 'Choose the %{n} high suggestions', highLeft.length, {
              n: highLeft.length,
            })
          }}
        </button>
        <router-link
          class="button"
          :to="{
            name: letterToDocumentType[document.document_type ?? ''] + '-edit',
            params: { id: document.document_id, lang: locale.lang },
          }"
          v-translate
        >
          Open the editor
        </router-link>
      </div>

      <!-- at the bottom of the screen while the box goes on below it, at the end of the box once it is reached -->
      <div v-if="drafts.size" class="save-bar" data-scroll-top-avoid>
        <button class="button is-primary is-small" :class="{ 'is-loading': busy }" :disabled="locked" @click="save">
          {{ $ngettext('Save %{n} change', 'Save %{n} changes', drafts.size, { n: drafts.size }) }}
        </button>
        <button class="button is-small" :disabled="busy" @click="drafts.clear()" v-translate>Discard</button>
        <span class="is-size-7 save-summary">{{ saveSummary }}</span>
      </div>
    </div>

    <link-suggestion-correct
      v-if="correcting"
      :suggestion="correcting"
      :fields="fields"
      :at="correctingAt"
      :locked="locked"
      @cancel="correcting = null"
      @apply="markCorrection"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, shallowRef, useId, watch } from 'vue';

import LinkSuggestionCorrect from './LinkSuggestionCorrect.vue';
import LinkSuggestionExcerpt from './LinkSuggestionExcerpt.vue';
import LinkSuggestionTarget from './LinkSuggestionTarget.vue';
import { documentRoute } from './deleted-documents';
import {
  excerptAt,
  excerptParts,
  inTextOrder,
  mainArea,
  mayHaveSaved,
  paragraphParts,
  type TextParts,
} from './link-suggestions';

import type { ApiData } from '@/js/apis/BaseApi';
import c2c from '@/js/apis/c2c';
import {
  LINK_SUGGESTION_DISMISS_REASONS,
  type LinkSuggestion,
  type LinkSuggestionApplyItem,
  type LinkSuggestionDismissReason,
  type SuggestedDocument,
  type SuggestedLocale,
} from '@/js/apis/c2c/schemas';
import { useGlobalProperties } from '@/js/composables/global-properties';
import constants from '@/js/constants';

const props = defineProps<{ locale: SuggestedLocale }>();
// the suggestions of the text changed (applied, dismissed, loaded again): the text may have left the list of the
// API, or moved in its order (by number of suggestions), so the next pages start before it
// drafts: how many changes are marked, not saved
const emit = defineEmits<{ changed: []; asked: [Promise<boolean>]; drafts: [number] }>();

type Done = {
  suggestion: LinkSuggestion;
  // the words linked: those of the correction, if any
  words: string;
  outcome: 'applied' | 'corrected' | 'dismissed';
  target: SuggestedDocument;
  versions?: { from: number | null; to: number | null };
  // to undo it (null: dismissed before, by someone else)
  decision: number | null;
  // its undo refused: the text changed since
  refused?: boolean;
};

// the place of the text a correction links instead of the suggested one, with its text: shown even once the texts loaded
// are dropped
type Place = { field: string; text: string; start: number; end: number };

// a suggestion marked: to apply (as suggested, or corrected), or to dismiss
type Draft =
  | { dismiss: false; item: LinkSuggestionApplyItem; target: SuggestedDocument; place?: Place }
  | { dismiss: true; reason?: LinkSuggestionDismissReason };

const { $gettext, $ngettext, $documentUtils } = useGlobalProperties();
const { letterToDocumentType } = constants;

const document = computed(() => props.locale.document);
const area = computed(() => mainArea(props.locale.document));

const suggestions = ref<LinkSuggestion[]>(inTextOrder(props.locale.suggestions, props.locale.document));
const version = ref(props.locale.version);
const done = ref<Done[]>([]);
const busy = ref(false);
/**
 * Tells the list a change is asked: the promise answers whether the text changed (or may have). A promise, not events:
 * its answer reaches the list even once this box is gone (the filters changed meanwhile).
 */
function started(): (changed: boolean) => void {
  let finish: (changed: boolean) => void = () => undefined;
  emit('asked', new Promise<boolean>((resolve) => (finish = resolve)));
  return finish;
}
const conflict = ref(false);
const failed = ref(false);
// a change without an answer: the suggestions shown may be gone, no other decision before they are loaded again
const unconfirmed = ref(false);
const locked = computed(() => busy.value || unconfirmed.value);
const correcting = ref<LinkSuggestion | null>(null);
// the mention Correct starts at, when another one than the suggested place
const correctingAt = ref<[string, number, number] | null>(null);
// the suggestion whose Dismiss menu is open
const dismissing = ref<number | null>(null);

// the texts of the locale, loaded at the first need: more context, the other mentions, a correction
const texts = shallowRef<ApiData | null>(null);
// the load of the texts, true once they are in fields (null: loaded again at the next need)
let textsLoad: Promise<boolean> | null = null;
const textsFailed = ref(false);
const fields = reactive<Record<string, string | null>>({});
const expanded = reactive(new Set<number>());
// closed at first, opened by a click on its header
const open = ref(false);
const boxId = `link-suggestions-${useId()}`;

function toggleOpen(event: MouseEvent) {
  if ((event.target as Element | null)?.closest('a')) {
    return;
  }
  open.value = !open.value;
}

const highOnes = computed(() => suggestions.value.filter((s) => s.level === 'high' && !s.stale));

// the suggestions marked, by id: saved together (one version of the text for its links)
const drafts = reactive(new Map<number, Draft>());
watch(
  () => drafts.size,
  (n) => emit('drafts', n)
);
// gone (the list replaced, its marks told lost): a save running sends nothing more after the request in flight
let gone = false;
onBeforeUnmount(() => {
  gone = true;
  emit('drafts', 0);
});
const highLeft = computed(() => highOnes.value.filter((s) => !drafts.has(s.id)));
const saveSummary = computed(() => {
  const dismissals = [...drafts.values()].filter((draft) => draft.dismiss).length;
  const links = drafts.size - dismissals;
  return [
    links
      ? $ngettext('%{n} link: one version of the text', '%{n} links: one version of the text', links, { n: links })
      : '',
    dismissals ? $ngettext('%{n} dismissal', '%{n} dismissals', dismissals, { n: dismissals }) : '',
  ]
    .filter(Boolean)
    .join(' · ');
});

const titleOf = (doc: SuggestedDocument) =>
  $documentUtils.getDocumentTitle({
    type: doc.document_type ?? '',
    title: doc.title,
    title_prefix: doc.title_prefix,
  }) || '#' + doc.document_id;

function fieldLabel(field: string): string {
  return $gettext(field);
}

/** The place marked for a suggestion, when not the suggested one (other words, another mention) */
function placeOf(suggestion: LinkSuggestion): Place | undefined {
  const draft = drafts.get(suggestion.id);
  return draft?.dismiss === false ? draft.place : undefined;
}

function partsOf(suggestion: LinkSuggestion): TextParts {
  const place = placeOf(suggestion);
  if (place) {
    const parts = expanded.has(suggestion.id) ? paragraphParts : excerptAt;
    return parts(place.text, place.start, place.end);
  }
  const text = fields[suggestion.field];
  if (expanded.has(suggestion.id) && typeof text === 'string') {
    return paragraphParts(text, suggestion.start, suggestion.end);
  }
  return excerptParts(suggestion);
}

// a text loaded (null: an empty field)
const hasText = (field: string) => typeof fields[field] === 'string';

function mentionParts(field: string, start: number, end: number): TextParts {
  return paragraphParts(fields[field] ?? '', start, end);
}

// the excerpt is cut, or it is the whole paragraph now
function canExpand(suggestion: LinkSuggestion): boolean {
  if (expanded.has(suggestion.id)) {
    return true;
  }
  const { before, after } = partsOf(suggestion);
  return before.startsWith('…') || after.endsWith('…');
}

// the load the texts in fields come from: an answer to an older load is not used
let textsGeneration = 0;

/** The texts are of another version now: dropped, loaded again at the next need */
function forgetTexts() {
  // a Correct dialog open (its modal does not keep the focus) reads them: closed
  correcting.value = null;
  texts.value = null;
  textsLoad = null;
  textsGeneration++;
  for (const field of Object.keys(fields)) {
    delete fields[field];
  }
}

/** The texts of the locale, in fields; false if they could not be loaded, or are of another version */
function loadTexts(): Promise<boolean> {
  if (!textsLoad) {
    textsFailed.value = false;
    const generation = textsGeneration;
    textsLoad = new Promise((resolve) => {
      texts.value = c2c.moderator.getDocumentLinkSuggestions(document.value.document_id).then(
        (response) => {
          if (generation !== textsGeneration) {
            // the texts changed while it was asked (an apply): the answer of a new load
            loadTexts().then(resolve);
            return;
          }
          const locale = response.data.locales.find((l) => l.lang === props.locale.lang);
          if (locale?.version !== version.value) {
            // edited since the list was loaded: the positions of the suggestions are not those of this text
            conflict.value = true;
            forgetTexts();
            resolve(false);
            return;
          }
          for (const [field, text] of Object.entries(locale.fields ?? {})) {
            fields[field] = text;
          }
          resolve(true);
        },
        () => {
          if (generation !== textsGeneration) {
            loadTexts().then(resolve);
            return;
          }
          textsFailed.value = true;
          forgetTexts();
          resolve(false);
        }
      );
    });
  }
  return textsLoad;
}

function toggle(suggestion: LinkSuggestion) {
  if (expanded.has(suggestion.id)) {
    expanded.delete(suggestion.id);
    return;
  }
  expanded.add(suggestion.id);
  loadTexts().then((loaded) => {
    if (!loaded) {
      expanded.delete(suggestion.id);
    }
  });
}

function closeDismiss(event: FocusEvent) {
  const menu = event.currentTarget as HTMLElement;
  if (!menu.contains(event.relatedTarget as Node | null)) {
    dismissing.value = null;
  }
}

function reasonsOf(suggestion: LinkSuggestion): string[] {
  const reasons: string[] = [];
  const { rule } = suggestion;
  if (suggestion.associated) {
    reasons.push($gettext('associated'));
  } else if (typeof suggestion.distance_km === 'number') {
    reasons.push($gettext('%{km} km', { km: Math.round(suggestion.distance_km * 10) / 10 }));
  }
  if (rule.startsWith('far')) {
    reasons.push($gettext('the only one of that name within 30 km'));
  }
  if (rule.endsWith('short')) {
    reasons.push($gettext('short name'));
  }
  if (rule.endsWith('route_title')) {
    reasons.push($gettext('route title alone'));
  }
  if (rule.endsWith('prefixed')) {
    reasons.push($gettext('with its waypoint'));
  }
  if (rule.startsWith('generic')) {
    reasons.push($gettext('generic word: %{word}', { word: rule.slice('generic_'.length) }));
  }
  if (!suggestion.capitalized) {
    reasons.push($gettext('lower case'));
  }
  return reasons;
}

function applyLabel(suggestion: LinkSuggestion): string {
  switch (suggestion.action) {
    case 'remove':
      return $gettext('Remove this link');
    case 'retarget':
      return $gettext('Retarget');
    default:
      return $gettext('Apply');
  }
}

function dismissLabel(reason: LinkSuggestionDismissReason): string {
  switch (reason) {
    case 'wrong_target':
      return $gettext('Wrong document');
    case 'not_a_name':
      return $gettext('Not a name here');
    default:
      return $gettext('Not useful');
  }
}

const isConflict = (error: unknown) => (error as { response?: { status?: number } })?.response?.status === 409;

/** Mark a suggestion to apply, as suggested or corrected: written with the others when the text is saved */
function mark(item: LinkSuggestionApplyItem, target?: SuggestedDocument) {
  const suggestion = suggestions.value.find((s) => s.id === item.id);
  if (locked.value || !suggestion || suggestion.stale) {
    return;
  }
  const { field, start, end } = item;
  const text = field === undefined ? null : fields[field];
  const place =
    field !== undefined && start !== undefined && end !== undefined && typeof text === 'string'
      ? { field, text, start, end }
      : undefined;
  drafts.set(item.id, { dismiss: false, item, target: target ?? suggestion.target, place });
}

function markDismissed(suggestion: LinkSuggestion, reason?: LinkSuggestionDismissReason) {
  dismissing.value = null;
  if (locked.value) {
    return;
  }
  drafts.set(suggestion.id, { dismiss: true, reason });
}

function markHigh() {
  highLeft.value.forEach((suggestion) => mark({ id: suggestion.id }));
}

function draftLabel(suggestion: LinkSuggestion): string {
  const draft = drafts.get(suggestion.id);
  if (draft?.dismiss) {
    return draft.reason
      ? $gettext('Dismissed when saved: %{reason}', { reason: dismissLabel(draft.reason) })
      : $gettext('Dismissed when saved');
  }
  if (draft && draft.target.document_id !== suggestion.target.document_id) {
    return $gettext('Linked to %{title} when saved', { title: titleOf(draft.target) });
  }
  switch (suggestion.action) {
    case 'remove':
      return $gettext('Link removed when saved');
    case 'retarget':
      return $gettext('Retargeted when saved');
    default:
      return draft?.item.field !== undefined ? $gettext('Linked there when saved') : $gettext('Linked when saved');
  }
}

/**
 * The marks of the suggestions as they are now: those gone or stale are dropped, and those at a place of the text
 * (other words, another mention) once it changed
 */
function keepDrafts(textChanged: boolean) {
  for (const [id, draft] of drafts) {
    const suggestion = suggestions.value.find((s) => s.id === id);
    if (!suggestion || suggestion.stale || (textChanged && !draft.dismiss && draft.item.field !== undefined)) {
      drafts.delete(id);
    }
  }
}

/** Save the marks of the text: one version with its links, then each dismissal */
async function save() {
  if (locked.value || version.value === null) {
    return;
  }
  const marked = suggestions.value.filter((s) => drafts.has(s.id));
  const items: LinkSuggestionApplyItem[] = [];
  const targets: Record<number, SuggestedDocument> = {};
  const dismissals: [LinkSuggestion, LinkSuggestionDismissReason | undefined][] = [];
  for (const suggestion of marked) {
    const draft = drafts.get(suggestion.id)!;
    if (draft.dismiss) {
      dismissals.push([suggestion, draft.reason]);
    } else {
      items.push(draft.item);
      targets[suggestion.id] = draft.target;
    }
  }
  busy.value = true;
  const finish = started();
  conflict.value = failed.value = false;
  let saved = false;
  try {
    if (items.length) {
      await applyItems(version.value, items, targets);
      saved = true;
    }
    for (const [suggestion, reason] of dismissals) {
      if (gone) {
        break;
      }
      // linked by the apply (its document): done
      if (!suggestions.value.some((s) => s.id === suggestion.id)) {
        drafts.delete(suggestion.id);
        continue;
      }
      await dismissOne(suggestion, reason);
      saved = true;
    }
    finish(true);
  } catch (error) {
    const maybe = mayHaveSaved(error);
    finish(saved || maybe);
    conflict.value = isConflict(error);
    unconfirmed.value = maybe;
    failed.value = !conflict.value && !maybe;
    if (maybe) {
      correcting.value = null;
    }
  } finally {
    busy.value = false;
    if (saved) {
      emit('changed');
    }
  }
}

async function applyItems(
  seen: number,
  items: LinkSuggestionApplyItem[],
  targets: Record<number, SuggestedDocument>
): Promise<void> {
  const { data } = await c2c.moderator.applyLinkSuggestions(document.value.document_id, props.locale.lang, seen, items);
  const ids = new Set(items.map((item) => item.id));
  const corrected = new Set(
    items
      .filter((item) => (item.target_id !== undefined || item.field !== undefined) && ids.has(item.id))
      .map((item) => item.id)
  );
  const decisions = new Map(data.decisions.map(({ suggestion, decision }) => [suggestion, decision]));
  for (const suggestion of suggestions.value.filter((s) => ids.has(s.id))) {
    const place = placeOf(suggestion);
    done.value.push({
      suggestion,
      words: place ? excerptAt(place.text, place.start, place.end).words : suggestion.matched,
      outcome: corrected.has(suggestion.id) ? 'corrected' : 'applied',
      target: targets[suggestion.id] ?? suggestion.target,
      versions: data.versions,
      decision: decisions.get(suggestion.id) ?? null,
    });
    drafts.delete(suggestion.id);
  }
  version.value = data.version;
  suggestions.value = inTextOrder(data.suggestions, props.locale.document);
  expanded.clear();
  // the texts changed: loaded again at the next need
  forgetTexts();
  keepDrafts(true);
}

async function dismissOne(suggestion: LinkSuggestion, reason?: LinkSuggestionDismissReason): Promise<void> {
  const { data } = await c2c.moderator.dismissLinkSuggestion(suggestion.id, reason);
  suggestions.value = suggestions.value.filter((s) => s.id !== suggestion.id);
  // the correction of that suggestion, open behind: it is gone
  if (correcting.value?.id === suggestion.id) {
    correcting.value = null;
  }
  done.value.push({
    suggestion,
    words: suggestion.matched,
    outcome: 'dismissed',
    target: suggestion.target,
    decision: data.decision,
  });
  drafts.delete(suggestion.id);
}

function correct(suggestion: LinkSuggestion, at: [string, number, number] | null = null) {
  loadTexts().then((loaded) => {
    // as it is now: an apply may have moved it, or replaced it, while the texts were loaded
    const current = suggestions.value.find((s) => s.id === suggestion.id);
    // not while a change is pending: its answer replaces the texts of the dialog
    // not when a correction is open already: a button behind it reached with the keyboard
    if (loaded && current && !current.stale && !locked.value && !correcting.value && !drafts.has(current.id)) {
      // a mention moved by an apply meanwhile: the dialog starts at the suggested place
      correctingAt.value =
        at && current.mentions.some(([field, start, end]) => field === at[0] && start === at[1] && end === at[2])
          ? at
          : null;
      correcting.value = current;
    }
  });
}

function markCorrection(item: LinkSuggestionApplyItem, target: SuggestedDocument) {
  // a change pending behind the dialog (it does not hold the keyboard): the correction is kept, to mark once
  // answered (an answer that may change the text closes it)
  if (locked.value) {
    return;
  }
  correcting.value = null;
  mark(item, target);
}

// a duplicate removed is undone from the history (its links); a duplicate dismissed, here
const canUndo = (item: Done) =>
  item.decision !== null && (item.outcome === 'dismissed' || item.suggestion.action !== 'remove');

/** Take back a decision saved: a dismissal, or a link (a new version of the text) */
function undo(item: Done) {
  if (locked.value || drafts.size || item.decision === null || version.value === null) {
    return;
  }
  busy.value = true;
  const finish = started();
  conflict.value = failed.value = false;
  const dismissal = item.outcome === 'dismissed';
  c2c.moderator.undoLinkSuggestion(item.decision, dismissal ? undefined : version.value).then(
    (response) => {
      const { data } = response;
      done.value = done.value.filter((d) => d !== item);
      // a link taken back writes a version; a dismissal none, but the text may have been edited by someone else since
      const textChanged = data.versions || data.version !== version.value;
      version.value = data.version;
      suggestions.value = inTextOrder(data.suggestions, props.locale.document);
      if (textChanged) {
        expanded.clear();
        forgetTexts();
      }
      busy.value = false;
      finish(true);
      emit('changed');
    },
    (error) => {
      busy.value = false;
      const maybe = mayHaveSaved(error);
      finish(maybe);
      unconfirmed.value = maybe;
      if (isConflict(error)) {
        // a link: the text was edited since; a dismissal: undone already, the text is to load again
        if (dismissal) {
          conflict.value = true;
        } else {
          item.refused = true;
        }
      } else {
        failed.value = !maybe;
      }
    }
  );
}

/** After a conflict or a failure: the version and the suggestions of the text now (the positions may have moved) */
function reload() {
  if (busy.value) {
    return;
  }
  busy.value = true;
  const finish = started();
  forgetTexts();
  textsFailed.value = false;
  // the texts asked meanwhile (more context, Correct) are those of this load: no other load answers after it
  let loaded: (ok: boolean) => void = () => {};
  textsLoad = new Promise((resolve) => (loaded = resolve));
  texts.value = c2c.moderator.getDocumentLinkSuggestions(document.value.document_id).then(
    (response) => {
      const locale = response.data.locales.find((l) => l.lang === props.locale.lang);
      const textChanged = version.value !== (locale?.version ?? null);
      version.value = locale?.version ?? null;
      for (const [field, text] of Object.entries(locale?.fields ?? {})) {
        fields[field] = text;
      }
      // no excerpt from this route: the whole paragraph is shown
      suggestions.value = inTextOrder(locale?.suggestions ?? [], props.locale.document);
      expanded.clear();
      for (const suggestion of suggestions.value) {
        expanded.add(suggestion.id);
      }
      keepDrafts(textChanged);
      // the texts of this version are in fields
      loaded(true);
      conflict.value = failed.value = unconfirmed.value = false;
      busy.value = false;
      finish(true);
      emit('changed');
    },
    () => {
      // loaded again at the next need
      textsLoad = null;
      loaded(false);
      busy.value = false;
      finish(false);
      failed.value = true;
    }
  );
}
</script>

<style scoped>
.box-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.25rem;
  cursor: pointer;
}

.box-title {
  min-width: 0;
  overflow-wrap: anywhere;
}

.button.is-ghost.box-toggle {
  margin-left: auto;
  border: none;
  text-decoration: none;
}

/* the ring for the keyboard only: a click on the header leaves none */
.button.is-ghost.box-toggle:focus:not(:focus-visible) {
  box-shadow: none;
}

.suggestion-line {
  border-top: 1px solid var(--c2c-grey-lighter);
  padding: 0.6rem 0;
}

.suggestion-line.is-done {
  padding: 0.4rem 0;
}

/* marked, not saved yet */
.suggestion-line.is-draft {
  background: var(--app-accent-background);
  border-left: 3px solid var(--c2c-secondary);
  padding-left: 0.5rem;
}

.draft-state {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem;
}

/* sticks to the bottom of the screen while the box goes on below it; at its end once the end is in sight. Above the
   bottom bar of the mobile shell (fixed, over the page): at the bottom of the screen, it would hide the bar */
.save-bar {
  position: sticky;
  bottom: var(--c2c-bottom-bar-height);
  z-index: 2;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  margin: 0.75rem -1.25rem -1.25rem;
  padding: 0.6rem 1.25rem;
  border-top: 2px solid var(--c2c-secondary);
  border-radius: 0 0 6px 6px;
  background: var(--app-surface);
  box-shadow: 0 -4px 8px rgb(0 0 0 / 8%);
}

.save-summary {
  color: var(--app-text-muted);
}

.excerpt {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.field-name {
  color: var(--c2c-grey);
  margin-right: 0.5rem;
  font-variant: small-caps;
}

.more-context {
  height: auto;
  padding: 0 0.25rem;
  vertical-align: baseline;
}

.mention {
  display: flex;
  gap: 0.5rem;
  align-items: flex-start;
  margin-top: 0.4rem;
}

.mention .excerpt {
  flex: 1;
}
</style>
