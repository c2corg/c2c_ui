<template>
  <div>
    <p class="mb-4" v-translate>
      The names of waypoints and routes written in the texts of the collaborative documents without a link, the
      documents linked twice and the links whose words name another document. Applying a suggestion writes a new version
      of the text, commented with the counts of the links.
    </p>

    <!-- not while a box saves: the list loaded again would take its box, and the Undo of what it saved, away -->
    <fieldset class="filters" :disabled="saving > 0">
      <div class="columns is-multiline is-mobile mb-2">
        <div class="column is-narrow">
          <label class="label is-small" for="link-suggestions-level" v-translate>Level</label>
          <div class="select is-small">
            <select id="link-suggestions-level" v-model="filters.level">
              <option value="">{{ $gettext('All') }}</option>
              <option value="high">{{ $gettext('high') }}</option>
              <option value="check">{{ $gettext('to check') }}</option>
            </select>
          </div>
        </div>
        <div class="column is-narrow">
          <label class="label is-small" for="link-suggestions-action" v-translate>Action</label>
          <div class="select is-small">
            <select id="link-suggestions-action" v-model="filters.action">
              <option value="">{{ $gettext('All') }}</option>
              <option value="add">{{ $gettext('Links to add') }}</option>
              <option value="remove">{{ $gettext('Duplicate links') }}</option>
              <option value="retarget">{{ $gettext('Links to another document') }}</option>
            </select>
          </div>
        </div>
        <div class="column is-narrow">
          <label class="label is-small" for="link-suggestions-rule" v-translate>Rule</label>
          <div class="select is-small">
            <select id="link-suggestions-rule" v-model="filters.rule">
              <option value="">{{ $gettext('All') }}</option>
              <option
                v-for="rule of ruleOptions"
                :key="rule.rule"
                :value="rule.rule"
                :title="ruleDescription(rule.rule, $gettext)"
              >
                {{ rule.rule }} ({{ rule.count }})
              </option>
            </select>
          </div>
        </div>
        <div class="column is-narrow">
          <label class="label is-small" for="link-suggestions-type" v-translate>Document type</label>
          <div class="select is-small">
            <select id="link-suggestions-type" v-model="filters.docType">
              <option value="">{{ $gettext('All') }}</option>
              <option v-for="type of DOCUMENT_TYPES" :key="type" :value="type">
                {{ $gettext(letterToDocumentType[type]) }}
              </option>
            </select>
          </div>
        </div>
        <div class="column is-narrow">
          <label class="label is-small" for="link-suggestions-lang" v-translate>Language</label>
          <div class="select is-small">
            <select id="link-suggestions-lang" v-model="filters.lang">
              <option value="">{{ $gettext('All') }}</option>
              <option v-for="lang of langs" :key="lang" :value="lang">{{ lang }}</option>
            </select>
          </div>
        </div>
        <div class="column is-narrow">
          <label class="label is-small" for="link-suggestions-area" v-translate>Range</label>
          <div class="select is-small">
            <select id="link-suggestions-area" v-model="filters.area">
              <option value="">{{ $gettext('All') }}</option>
              <option v-for="range of ranges" :key="range.document_id" :value="String(range.document_id)">
                {{ range.title ?? '#' + range.document_id }} ({{ range.texts }})
              </option>
            </select>
          </div>
        </div>
        <div class="column is-narrow quality-column">
          <button
            class="button is-small"
            :class="{ 'is-loading': savingNames > 0 }"
            :disabled="savingNames > 0"
            @click="showQuality = true"
          >
            <fa-icon icon="chart-bar" class="mr-1" />
            <span v-translate>Quality</span>
          </button>
        </div>
      </div>
    </fieldset>
    <p v-if="waitingSaves" class="help mb-2" v-translate>
      The list is loaded again once the changes being saved are answered.
    </p>
    <p v-else-if="saving > 0" class="help mb-2" v-translate>The filters wait for the changes being saved.</p>

    <link-suggestion-quality v-if="showQuality" :save-name="saveName" @close="closeQuality" />

    <!-- kept over a name changed for the marks not saved: loaded again on demand (also with no More) -->
    <div v-if="outdated" class="notification is-warning outdated">
      <span v-translate>The names changed since this list was loaded.</span>
      <button class="button is-small ml-2" :disabled="saving > 0" @click="reloadOutdated" v-translate>
        Load the list again
      </button>
    </div>

    <div v-if="page.error && !locales.length" class="notification is-danger">
      <span v-translate>The suggestions could not be loaded.</span>
      <button class="button is-small ml-2" @click="loadMore" v-translate>Try again</button>
    </div>
    <p v-else-if="!page.loading && locales.length === 0" class="has-text-grey" v-translate>
      No suggestion with these filters.
    </p>
    <p v-else-if="!page.loading || locales.length" class="has-text-grey is-size-7 mb-2">
      {{ $gettext('Texts found:') }} {{ total }}
      <template v-if="counts">
        · {{ $gettext('Suggestions:') }}
        <!-- with a level chosen, the API counts that level only: the other would read 0 -->
        <template v-if="filters.level !== 'check'">{{ $gettext('high') }} {{ counts.high ?? 0 }}</template>
        <template v-if="!filters.level"> · </template>
        <template v-if="filters.level !== 'high'">{{ $gettext('to check') }} {{ counts.check ?? 0 }}</template>
      </template>
    </p>

    <link-suggestion-box
      v-for="locale of locales"
      :key="`${generation}-${locale.document.document_id}-${locale.lang}`"
      :locale="locale"
      :inert="waitingSaves || undefined"
      @changed="changed.add(key(locale))"
      @asked="(done: Promise<boolean>) => track(locale, done)"
      @drafts="(n: number) => setUnsaved(locale, n)"
    />

    <div class="has-text-centered mt-4">
      <!-- a page after the first: tried again from where the list is, the texts shown stay -->
      <div v-if="page.error && locales.length" class="notification is-danger has-text-left">
        <span v-translate>The suggestions could not be loaded.</span>
        <button class="button is-small ml-2" @click="loadMore" v-translate>Try again</button>
      </div>
      <button
        v-if="more && !page.error"
        class="button"
        :class="{ 'is-loading': page.loading }"
        :disabled="page.loading || waitingSaves"
        data-scroll-top-avoid
        @click="loadMore"
        v-translate
      >
        More
      </button>
      <span v-else-if="page.loading" class="button is-loading is-white" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import LinkSuggestionBox from './LinkSuggestionBox.vue';
import LinkSuggestionQuality from './LinkSuggestionQuality.vue';
import { mayHaveSaved, ruleDescription } from './link-suggestions';

import type { ApiData } from '@/js/apis/BaseApi';
import c2c from '@/js/apis/c2c';
import type {
  LinkSuggestionAction,
  LinkSuggestionLevel,
  LinkSuggestionNameAction,
  RangeCount,
  SuggestedLocale,
} from '@/js/apis/c2c/schemas';
import { useGlobalProperties } from '@/js/composables/global-properties';
import constants from '@/js/constants';

const PAGE_SIZE = 30;

// the documents whose texts are analysed: the collaborative ones (not the outings, accident reports and personal
// articles)
const DOCUMENT_TYPES = ['w', 'r', 'c', 'b', 'a'];

const { letterToDocumentType, langs } = constants;
const { $gettext } = useGlobalProperties();

const LEVELS: LinkSuggestionLevel[] = ['high', 'check'];
const ACTIONS: LinkSuggestionAction[] = ['add', 'remove', 'retarget'];

// the filters are in the address (as the searches of the documents): a page loaded again keeps them
const route = useRoute();
const router = useRouter();
// the name of each filter in the address
const QUERY_KEYS = {
  level: 'level',
  action: 'action',
  rule: 'rule',
  docType: 'type',
  lang: 'lang',
  area: 'area',
} as const;

/** The filters of the address, each one checked: an unknown value is no filter */
function filtersOfRoute() {
  const value = (name: string) => {
    const found = route.query[name];
    return typeof found === 'string' ? found : '';
  };
  const level = value(QUERY_KEYS.level) as LinkSuggestionLevel;
  const action = value(QUERY_KEYS.action) as LinkSuggestionAction;
  const rule = value(QUERY_KEYS.rule);
  const docType = value(QUERY_KEYS.docType);
  const lang = value(QUERY_KEYS.lang);
  const area = value(QUERY_KEYS.area);
  return {
    level: LEVELS.includes(level) ? level : ('' as const),
    action: ACTIONS.includes(action) ? action : ('' as const),
    rule: /^[a-z_]+$/.test(rule) ? rule : '',
    docType: DOCUMENT_TYPES.includes(docType) ? docType : '',
    lang: (langs as readonly string[]).includes(lang) ? lang : '',
    area: /^\d+$/.test(area) ? area : '',
  };
}

// every level and action by default
const filters = reactive<{
  level: LinkSuggestionLevel | '';
  action: LinkSuggestionAction | '';
  rule: string;
  docType: string;
  lang: string;
  area: string;
}>(filtersOfRoute());

// the filters chosen written in the address, in place (no step in the history), the others left out
watch(
  () => ({ ...filters }),
  (now) => {
    const query = { ...route.query };
    for (const [name, key] of Object.entries(QUERY_KEYS)) {
      const value = now[name as keyof typeof now];
      if (value) {
        query[key] = value;
      } else {
        delete query[key];
      }
    }
    router.replace({ query });
  }
);

// the address changed otherwise (the tab clicked again, without filters): the filters follow it. Those written above
// are the same: nothing changes.
watch(
  () => route.query,
  () => {
    const asked = filtersOfRoute();
    for (const name of Object.keys(asked) as (keyof typeof asked)[]) {
      if (filters[name] !== asked[name]) {
        (filters[name] as string) = asked[name];
      }
    }
  }
);

const locales = ref<SuggestedLocale[]>([]);
const total = ref(0);
const counts = ref<Record<string, number> | null>(null);
// the ranges of the texts, for the area filter: those of the first page (all the filters but the area)
const ranges = ref<RangeCount[]>([]);
const rules = ref<{ rule: string; count: number }[]>([]);
// the rule chosen stays in the list, also without suggestions left (or before the rules are loaded)
const ruleOptions = computed(() =>
  filters.rule && !rules.value.some(({ rule }) => rule === filters.rule)
    ? [...rules.value, { rule: filters.rule, count: 0 }]
    : rules.value
);
// the list the answers are for: a page asked before the filters changed is dropped
const generation = ref(0);
// where the last page ended in the list of the API
let end = 0;
// the texts whose suggestions changed since the last page was asked: out of the list of the API now, or elsewhere in its
// order (by number of suggestions). Each may have left the texts before the end, so the next page starts that many texts
// before it (the texts already loaded are left out).
const changed = reactive(new Set<string>());
// the changes asked, not answered yet: the API may have done them, and the list not know it yet. Kept when the filters
// change: a change asked before may be done after the first page of the new list.
const pending = new Set<Promise<boolean>>();
// how many of them: the filters wait for them
const saving = ref(0);
// texts left after the last page asked
const more = ref(false);
const page = shallowRef<ApiData>(load(0));

// the quality dialog shown; a name set otherwise there: suggestions removed or moved to "to check"
const showQuality = ref(false);
const namesChanged = ref(false);

// the last request of the rules: an answer to an older one is dropped
let rulesAsked = 0;

function loadRules() {
  const asked = ++rulesAsked;
  c2c.moderator.getLinkSuggestionRules().then(
    (response) => {
      if (asked !== rulesAsked) {
        return;
      }
      rules.value = response.data.rules
        .map(({ rule, open }) => ({ rule, count: Object.values(open).reduce((a, b) => a + b, 0) }))
        .filter((rule) => rule.count > 0)
        .sort((a, b) => b.count - a.count);
    },
    () => undefined
  );
}

loadRules();

// the names being saved: the Quality dialog opens again once they are, so as to show what was saved
const savingNames = ref(0);

async function saveName(key: string, action: LinkSuggestionNameAction | null) {
  savingNames.value++;
  try {
    const response = await c2c.moderator.setLinkSuggestionName(key, action);
    nameChanged();
    return response.data.action;
  } catch (error) {
    if (mayHaveSaved(error)) {
      nameChanged();
    }
    throw error;
  } finally {
    savingNames.value--;
  }
}

// the list and the rules load again once the dialog is closed, or at once if it is closed already
function nameChanged() {
  if (showQuality.value) {
    namesChanged.value = true;
  } else {
    refreshAfterNames();
  }
}

function closeQuality() {
  showQuality.value = false;
  if (namesChanged.value) {
    namesChanged.value = false;
    refreshAfterNames();
  }
}

// the list loaded before a name changed, kept for the marks not saved: its offsets may skip texts now
const outdated = ref(false);

// marks not saved are kept on a refusal: the list stays as it is (the suggestions a name removed are stale on save),
// and is loaded again from its start by More
function refreshAfterNames() {
  loadRules();
  if (leaveUnsaved()) {
    reload();
  } else {
    outdated.value = true;
  }
}

function reloadOutdated() {
  if (leaveUnsaved()) {
    reload();
  }
}

function load(offset: number, counted: string[] = []): ApiData {
  const asked = generation.value;
  return c2c.moderator
    .getLinkSuggestions(offset, PAGE_SIZE, {
      level: filters.level || undefined,
      action: filters.action || undefined,
      rule: filters.rule || undefined,
      docType: filters.docType || undefined,
      lang: filters.lang || undefined,
      area: filters.area ? Number(filters.area) : undefined,
    })
    .then(
      (response) => {
        if (asked !== generation.value) {
          return;
        }
        const { data } = response;
        const known = new Set(locales.value.map(key));
        locales.value.push(...data.locales.filter((locale) => !known.has(key(locale))));
        total.value = data.total;
        if (changed.size || pending.size) {
          // texts changed while the page was asked, or a change not answered yet: the API may have computed it after,
          // with texts moved before its offset. Its texts are kept, not where it ends: the next page starts as many
          // texts before it.
          end = offset;
          more.value = true;
        } else {
          end = offset + data.locales.length;
          more.value = end < data.total;
        }
        counts.value = data.counts;
        // an area chosen: its ranges stay those of the list without it (unless none was read: the address chose it)
        if (data.ranges && (!filters.area || !ranges.value.length)) {
          ranges.value = data.ranges;
        }
      },
      () => {
        // the page not loaded: its changed texts count for the next one
        if (asked === generation.value) {
          counted.forEach((text) => changed.add(text));
        }
      }
    );
}

function track(locale: SuggestedLocale, done: Promise<boolean>) {
  pending.add(done);
  saving.value++;
  done.then((changedIt) => {
    pending.delete(done);
    saving.value--;
    // also once its box is gone: the text may be in the list of the filters now
    if (changedIt) {
      changed.add(key(locale));
    }
  });
}

const key = (locale: SuggestedLocale) => `${locale.document.document_id}-${locale.lang}`;

function loadMore() {
  // one page at a time: an older answer would set where the list ends after a newer one
  // nor while the list waits to be loaded again: the page would be dropped
  if (page.value.loading || waitingSaves.value) {
    return;
  }
  if (outdated.value) {
    reloadOutdated();
    return;
  }
  const counted = [...changed];
  changed.clear();
  page.value = load(Math.max(0, end - counted.length), counted);
}

// the changes marked in the boxes, not saved, by text: lost when the list is loaded again, or the page left
const unsaved = reactive(new Map<string, number>());
const unsavedCount = computed(() => [...unsaved.values()].reduce((a, b) => a + b, 0));

function setUnsaved(locale: SuggestedLocale, n: number) {
  if (n) {
    unsaved.set(key(locale), n);
  } else {
    unsaved.delete(key(locale));
  }
}

const leaveUnsaved = () =>
  !unsavedCount.value || window.confirm($gettext('Changes are marked, not saved: they will be lost. Go on?'));

// another page (the filters change the query of this one, and ask themselves)
const removeGuard = router.beforeEach((to, from) => to.path === from.path || leaveUnsaved());

function beforeUnload(event: BeforeUnloadEvent) {
  if (unsavedCount.value) {
    event.preventDefault();
  }
}

onMounted(() => window.addEventListener('beforeunload', beforeUnload));
onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', beforeUnload);
  removeGuard();
});

// the filters put back as they were (the changes not saved kept): that change loads nothing
let restoring = false;
// the loss of the changes not saved accepted: asked once for the filters changed (the area may be reset after)
let accepted = false;

watch(
  () => ({ ...filters }),
  (now, before) => {
    if (restoring) {
      restoring = false;
      return;
    }
    if (!accepted) {
      if (!leaveUnsaved()) {
        restoring = true;
        Object.assign(filters, before);
        return;
      }
      accepted = true;
    }
    // the ranges of another list: the area chosen may not be in it
    if (now.area === before.area && now.area) {
      filters.area = '';
      return;
    }
    reload();
  }
);

// the list loaded again once the changes asked are answered (the filters set from the address meanwhile): their boxes
// would be taken away, with the Undo of what they saved. Meanwhile the boxes take no change (it would be lost unasked)
const waitingSaves = ref(false);

// the list again from its start
function reload() {
  if (pending.size) {
    if (!waitingSaves.value) {
      waitingSaves.value = true;
      void Promise.allSettled([...pending]).then(() => {
        waitingSaves.value = false;
        reload();
      });
    }
    return;
  }
  generation.value++;
  accepted = false;
  outdated.value = false;
  unsaved.clear();
  locales.value = [];
  changed.clear();
  end = 0;
  more.value = false;
  total.value = 0;
  counts.value = null;
  page.value = load(0);
}
</script>

<style scoped>
.filters {
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

/* at the end of the filters, level with their selects */
.quality-column {
  align-self: flex-end;
  margin-left: auto;
}
</style>
