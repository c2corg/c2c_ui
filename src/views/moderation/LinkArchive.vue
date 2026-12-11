<template>
  <!-- no copy found by the link checker: the calendar of the archive, to look by hand -->
  <p v-if="!archive.url" class="is-size-7 mt-2 archive-none">
    <span class="tag is-light">{{ $gettext('No archive') }}</span>
    <a :href="calendar" target="_blank" rel="noopener noreferrer" class="ml-1 archive-calendar">
      {{ $gettext('search the calendar of the Wayback Machine') }}&nbsp;↗
    </a>
    <button
      type="button"
      class="link-button ml-1 archive-other"
      :aria-expanded="choosing"
      :disabled="!!busy"
      @click="choosing = !choosing"
    >
      {{ $gettext('paste a copy found there') }}
    </button>
  </p>

  <!-- refused: a tag, the panel back on demand -->
  <p v-else-if="archive.review === 'refused' && !reopened" class="is-size-7 mt-2 archive-refused">
    <span class="tag is-light" :title="decidedBy">{{ $gettext('No usable archive') }}</span>
    <button type="button" class="link-button ml-1 has-text-grey archive-reopen" @click="reopened = true">
      {{ $gettext('change') }}
    </button>
  </p>

  <details v-else class="archive mt-2" :open="reopened || undefined">
    <summary class="is-size-7 archive-summary">
      <template v-if="validated">
        <span class="tag is-success is-light mr-1">{{ $gettext('Archive') }}</span>
        <span>{{ $gettext('Replaced by the archived copy of %{date}', { date: capturedOn }) }}</span>
        <span v-if="decidedBy" class="has-text-grey"> · {{ decidedBy }}</span>
      </template>
      <template v-else>
        <span class="tag is-info is-light mr-1">{{ $gettext('Archive') }}</span>
        <span class="has-text-link">{{ proposal }}</span>
        <span v-for="doubt of doubts" :key="doubt" class="tag is-warning is-light ml-1 archive-doubt">{{
          doubtLabel(doubt)
        }}</span>
      </template>
    </summary>

    <div class="is-size-7 mt-2">
      <p v-if="!validated" class="has-text-grey archive-explain" v-translate>
        The Wayback Machine (web.archive.org) keeps old copies of the pages. Replace writes the address of this copy in
        the texts: the readers who click see the page as it was, the label of the link does not change. Each document
        gets a new version in your name.
      </p>

      <p class="mt-2">
        <span v-if="!validated">{{ $gettext('Copy of') }} </span>
        <a
          :href="archive.url"
          target="_blank"
          rel="noopener noreferrer"
          class="archive-open"
          @click="opened = true"
          @auxclick="opened = true"
        >
          {{ validated ? $gettext('Open the copy') : capturedOn }}&nbsp;↗
        </a>
        <template v-if="archive.title"> · « {{ archive.title }} »</template>
        <span v-if="!validated" class="has-text-grey archive-why"> — {{ why }}</span>
      </p>

      <ul v-if="!validated && doubts.length" class="mt-1 archive-doubts">
        <li v-for="doubt of doubts" :key="doubt" class="has-text-warning-dark">{{ doubtHelp(doubt) }}</li>
      </ul>

      <!-- the copy to look at before using it: what an archive often misses -->
      <div v-if="!validated" class="notification is-info is-light mt-2 mb-0 archive-check">
        <p v-if="!opened" class="has-text-weight-semibold archive-open-first" v-translate>
          Open the copy first, then check it:
        </p>
        <p v-else class="has-text-weight-semibold" v-translate>In the copy opened:</p>
        <label class="checkbox is-block mt-1">
          <input v-model="samePage" type="checkbox" class="archive-same-page" :disabled="!opened" />
          {{ $gettext('It is the page the text cites (not the home page, not another page)') }}
        </label>
        <label class="checkbox is-block">
          <input v-model="usefulContent" type="checkbox" class="archive-content" :disabled="!opened" />
          {{ $gettext('The useful content is there (text, topo, images, PDF)') }}
        </label>
        <div class="buttons are-small mt-2 mb-0">
          <button
            type="button"
            class="button is-info archive-use"
            :class="{ 'is-loading': busy === 'use' }"
            :disabled="!checked || !!busy"
            @click="decide('use')"
          >
            {{ $gettext('Replace with the archive') }}
          </button>
          <button
            v-if="archive.review !== 'refused'"
            type="button"
            class="button is-light archive-refuse"
            :class="{ 'is-loading': busy === 'refuse' }"
            :disabled="!!busy"
            @click="decide('refuse')"
          >
            {{ $gettext('No usable archive') }}
          </button>
          <button
            v-else
            type="button"
            class="button is-light archive-cancel"
            :class="{ 'is-loading': busy === 'cancel' }"
            :disabled="!!busy"
            @click="decide('cancel')"
          >
            {{ $gettext('Undo the decision') }}
          </button>
        </div>
      </div>

      <p v-if="validated" class="mt-1 has-text-grey" v-translate>
        The texts link this copy. Choose another copy of the page, or undo: the texts link the address again (a new
        version of each document).
      </p>
      <div class="buttons are-small mt-2 mb-0">
        <button
          type="button"
          class="button archive-other"
          :aria-expanded="choosing"
          :disabled="!!busy"
          @click="choosing = !choosing"
        >
          {{ $gettext('Choose another copy') }}
        </button>
        <button
          v-if="validated"
          type="button"
          class="button is-light archive-cancel"
          :class="{ 'is-loading': busy === 'cancel' }"
          :disabled="!!busy"
          @click="decide('cancel')"
        >
          {{ $gettext('Undo the decision') }}
        </button>
      </div>
    </div>
  </details>

  <!-- another copy of the page, picked in the calendar of the archive -->
  <form v-if="choosing" class="mt-2 archive-choose" @submit.prevent="decide('use', other.trim())">
    <p class="mb-1">
      <a :href="calendar" target="_blank" rel="noopener noreferrer" class="archive-calendar">
        {{ $gettext('the calendar of the Wayback Machine') }}&nbsp;↗
      </a>
      — {{ $gettext('open a copy, check it, then paste its address:') }}
    </p>
    <div class="field has-addons">
      <div class="control is-expanded">
        <input
          v-model="other"
          type="url"
          class="input is-small archive-other-url"
          placeholder="https://web.archive.org/web/20120101000000/…"
          :aria-label="$gettext('Address of the copy')"
          required
        />
      </div>
      <div class="control">
        <button
          type="submit"
          class="button is-small is-info archive-other-use"
          :class="{ 'is-loading': busy === 'use' }"
          :disabled="!copyPattern.test(other.trim()) || !!busy"
        >
          {{ $gettext('Use this copy') }}
        </button>
      </div>
    </div>
  </form>

  <p v-if="error" class="notification is-danger is-light is-size-7 mt-2 archive-error">{{ error }}</p>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';

import c2c from '@/js/apis/c2c';
import { apiErrors } from '@/js/apis/c2c/api-errors';
import type { ExternalLink, LinkArchive, LinkArchiveAction } from '@/js/apis/c2c/schemas';
import { useGlobalProperties } from '@/js/composables/global-properties';

type Decision = {
  url: string;
  archive: LinkArchive | null;
  documents: number[];
  skipped: { document_id: number; lang?: string | null; field?: string | null }[];
};

const props = defineProps<{ link: ExternalLink; archive: LinkArchive }>();
const emit = defineEmits<{ decided: [decision: Decision, action: LinkArchiveAction] }>();

const { $gettext, $dateUtils } = useGlobalProperties();

// an address of a copy, as the API takes it
const copyPattern = /^https?:\/\/web\.archive\.org\/web\/\d{14}\/https?:\/\/.+$/;

const validated = computed(() => props.archive.review === 'validated');
// a domain that may have changed hands: the copy proposed is one from before (as the API chooses it)
const takenOver = computed(
  () => ['parked', 'suspect'].includes(props.link.status) || props.link.review === 'taken_over'
);
const doubts = computed(() => props.archive.doubts.filter((doubt) => DOUBTS.includes(doubt)));
const calendar = computed(() => `https://web.archive.org/web/*/${props.link.url}`);
const capturedOn = computed(() =>
  props.archive.captured_at ? $dateUtils.toLocalizedString(props.archive.captured_at, 'll') : '?'
);

// the summary of a proposed copy: before a domain changed hands, said so (one whole sentence each)
const proposal = computed(() =>
  takenOver.value
    ? $gettext('Replace the link with its archived copy (Wayback Machine, %{date}, before the domain changed hands)', {
        date: capturedOn.value,
      })
    : $gettext('Replace the link with its archived copy (Wayback Machine, %{date})', { date: capturedOn.value })
);

const decidedBy = computed(() => {
  if (!props.archive.reviewed_at) {
    return '';
  }
  const on = $dateUtils.toLocalizedString(props.archive.reviewed_at, 'll');
  const name = props.archive.reviewed_by?.name;
  return name ? `${name}, ${on}` : on;
});

/** Why this copy: the date the link checker chose it from */
const why = computed(() => {
  const { last_ok_at: lastOk } = props.link;
  const captured = props.archive.captured_at;
  if (lastOk && !takenOver.value && captured) {
    const on = $dateUtils.toLocalizedString(lastOk, 'll');
    return captured <= lastOk
      ? $gettext('the last copy before the page was last seen working (%{date})', { date: on })
      : $gettext('the first copy after the page was last seen working (%{date}): none before', { date: on });
  }
  return $gettext('the first good copy after the link was added, as far as known');
});

// the panel opened again from the tag of a refused copy
const reopened = ref(false);
// the copy opened: the checklist can be ticked
const opened = ref(false);
const samePage = ref(false);
const usefulContent = ref(false);
const checked = computed(() => opened.value && samePage.value && usefulContent.value);
const choosing = ref(false);
const other = ref('');
const busy = ref<LinkArchiveAction | null>(null);
const error = ref('');

const DOUBTS: string[] = ['file', 'soft_404', 'parked', 'title_changed', 'home'];

function doubtLabel(doubt: string): string {
  switch (doubt) {
    case 'file':
      return $gettext('A file');
    case 'soft_404':
      return $gettext('Page not found?');
    case 'parked':
      return $gettext('Domain for sale?');
    case 'title_changed':
      return $gettext('Other title');
    default:
      return $gettext('Home page?');
  }
}

function doubtHelp(doubt: string): string {
  switch (doubt) {
    case 'file':
      return $gettext(
        'The copy is a file (PDF, image...), not a web page: open it to see whether it is the right one.'
      );
    case 'soft_404':
      return $gettext('The title of the copy says the page was not found.');
    case 'parked':
      return $gettext('The copy looks like a domain for sale.');
    case 'title_changed':
      return $gettext('The title of the copy is not the one of the page when the link was first checked.');
    default:
      return $gettext('The copy looks like the home page of the site, not the page cited.');
  }
}

/** Why the API refused, translated */
function errorOf(failure: unknown): string {
  switch (apiErrors(failure)[0]?.description) {
    case 'not a copy of this link in the Wayback Machine':
      return $gettext('This address is not a copy of this link in the Wayback Machine.');
    case 'no copy of this link':
      return $gettext('No copy of this link.');
    case 'the texts link the copy: cancel first':
      return $gettext('The texts link the copy: undo the decision first.');
    default:
      return $gettext('The change could not be saved.');
  }
}

function decide(action: LinkArchiveAction, archiveUrl?: string) {
  busy.value = action;
  error.value = '';
  c2c.moderator.archiveExternalLink(props.link.url, action, archiveUrl).then(
    ({ data }) => {
      busy.value = null;
      reopened.value = false;
      choosing.value = false;
      other.value = '';
      emit('decided', data, action);
    },
    (failure: unknown) => {
      busy.value = null;
      error.value = errorOf(failure);
    }
  );
}
</script>

<style scoped>
.archive {
  border: 1px solid var(--c2c-grey-lightest);
  border-radius: 4px;
  padding: 0.4rem 0.75rem;
}

.archive-summary {
  cursor: pointer;
  overflow-wrap: anywhere;
}

.archive-doubts {
  list-style: disc inside;
}

.archive-check {
  padding: 0.75rem;
}

.link-button {
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  cursor: pointer;
  text-decoration: underline;
}
</style>
