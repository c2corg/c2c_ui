<template>
  <modal-card ref="modal" @hide="shown = false">
    <template #title>
      <div v-translate>Insert link</div>
    </template>

    <div class="tabs">
      <ul role="tablist">
        <li :class="{ 'is-active': tab === 'document' }">
          <a
            :id="`${uid}-tab-document`"
            role="tab"
            :aria-controls="`${uid}-panel`"
            :aria-selected="tab === 'document'"
            href="#"
            @click.prevent="tab = 'document'"
          >
            {{ $gettext('Camptocamp document') }}
          </a>
        </li>
        <li :class="{ 'is-active': tab === 'address' }">
          <a
            :id="`${uid}-tab-address`"
            role="tab"
            :aria-controls="`${uid}-panel`"
            :aria-selected="tab === 'address'"
            href="#"
            @click.prevent="tab = 'address'"
          >
            {{ $gettext('Web address') }}
          </a>
        </li>
      </ul>
    </div>

    <!-- a document of the site: [[type/id|label]] -->
    <div
      v-if="tab === 'document'"
      :id="`${uid}-panel`"
      class="field"
      role="tabpanel"
      :aria-labelledby="`${uid}-tab-document`"
    >
      <label class="label">{{ $gettext('Search a document') }}</label>
      <input-document
        v-if="shown"
        ref="search"
        :document-type="DOCUMENT_TYPES"
        :model-value="target"
        :initial-text="initialText"
        :load-suggestions="documents.length ? loadAssociated : undefined"
        :suggestions-header="$gettext('Associated with this document')"
        :placeholder="$gettext('Title of a waypoint, a route, an article…')"
        @add="pick"
      />
      <p v-if="target" class="target">
        <icon-document :document-type="$documentUtils.getDocumentType(target.type)" class="has-text-primary" />
        <document-title :document="target" />
      </p>
    </div>

    <!-- a web address; one of a document of the site is written [[type/id#anchor|label]] too -->
    <div v-else :id="`${uid}-panel`" class="field" role="tabpanel" :aria-labelledby="`${uid}-tab-address`">
      <label class="label" :for="`${uid}-url`">{{ $gettext('Web address') }}</label>
      <div class="control">
        <input :id="`${uid}-url`" ref="urlInput" v-model="url" class="input" inputmode="url" placeholder="https://" />
      </div>
      <p v-if="address" class="help" role="status">
        <template v-if="resolved">
          {{
            $gettext('A page of camptocamp.org: written as an internal link to “%{title}”.', { title: resolved.title })
          }}
        </template>
        <template v-else>{{ $gettext('A page of camptocamp.org: written as an internal link.') }}</template>
      </p>
    </div>

    <div class="field">
      <label class="label" :for="`${uid}-label`">
        {{ $filters.uppercaseFirstLetter($gettext('text to display')) }}
      </label>
      <div class="control">
        <input :id="`${uid}-label`" v-model="label" class="input" :placeholder="defaultLabel" />
      </div>
    </div>

    <p v-if="written" class="written">
      <span class="help">{{ $gettext('Will write') }}</span>
      <code>{{ written }}</code>
    </p>

    <template #footer>
      <div class="buttons">
        <button class="button is-primary" :disabled="!written" @click="insert" v-translate>Insert link</button>
        <button class="button" @click="hide" v-translate>Cancel</button>
      </div>
    </template>
  </modal-card>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, useId, useTemplateRef, watch, type PropType } from 'vue';

import { linkMarkup, parseInsertedLink, type PendingDocumentLink } from './link-helper';

import c2c from '@/js/apis/c2c';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { parseSiteDocumentAddress } from '@/js/site-links';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

// the types a link points to most, searched at once (the results come grouped by type)
const DOCUMENT_TYPES = ['waypoint', 'route', 'article', 'book', 'area', 'outing'];

const props = defineProps({
  // the documents associated with the edited one: proposed first
  documents: {
    type: Array as PropType<C2cDocument[]>,
    default: () => [],
  },
});

const emit = defineEmits<{ insert: [written: string, pending: PendingDocumentLink | null] }>();

const { $gettext, $documentUtils, $language } = useGlobalProperties();

// the ids of this dialog: one per text field of the form, all kept in the page
const uid = useId();

const modal = useTemplateRef<{ show(): void; hide(): void }>('modal');
const search = useTemplateRef<{ focus(): void }>('search');
const urlInput = useTemplateRef<HTMLInputElement>('urlInput');

// the search is mounted again at each opening, with the words selected then
const shown = ref(false);
const tab = ref<'document' | 'address'>('document');
const initialText = ref('');
const target = ref<C2cDocument | null>(null);
const url = ref('');
const label = ref('');

const loadAssociated = () => Promise.resolve(props.documents);

function pick(document: C2cDocument) {
  target.value = document;
}

const targetTitle = computed(() => (target.value ? $documentUtils.getDocumentTitle(target.value) : ''));

// the document of an address of the site, and its link and title once the API gave them
const address = computed(() => parseSiteDocumentAddress(url.value));
const resolved = ref<{ documentId: number; link: string; title: string } | null>(null);

// the document of the address typed, read once per address (the one asked for, or got)
let resolving: number | null = null;

function resolve(current: ReturnType<typeof parseSiteDocumentAddress>) {
  if (!current || resolved.value?.documentId === current.documentId || resolving === current.documentId) {
    return;
  }
  resolved.value = null;
  resolving = current.documentId;
  const done = () => {
    if (resolving === current.documentId) {
      resolving = null;
    }
  };
  c2c.getDocumentLink(current.documentId, $language.current).then(
    (response) => {
      done();
      // the address may have changed meanwhile
      if (address.value?.documentId !== current.documentId) {
        return;
      }
      const doc = response.data;
      resolved.value = {
        documentId: current.documentId,
        link: doc.link,
        title: $documentUtils.getDocumentTitle({
          type: doc.document_type,
          title: doc.title,
          title_prefix: doc.title_prefix,
        }),
      };
    },
    // unknown, or the API failing: written as a web link, made internal later if the API answers then
    done
  );
}

watch(address, resolve);

const defaultLabel = computed(() => {
  if (tab.value === 'document') {
    return targetTitle.value || $gettext('The title of the document');
  }
  return (address.value && resolved.value?.title) || $gettext('text to display');
});

const link = computed(() =>
  linkMarkup({
    tab: tab.value,
    target: target.value ? { type: target.value.type, document_id: target.value.document_id } : null,
    targetPath: target.value ? $documentUtils.getDocumentType(target.value.type) + 's' : null,
    targetTitle: targetTitle.value,
    url: url.value,
    address: address.value,
    resolved: resolved.value?.documentId === address.value?.documentId ? resolved.value : null,
    label: label.value,
  })
);

const written = computed(() => link.value?.written ?? '');

/** Open the dialog on the selected words: an address goes to the web tab, other words are searched */
function show(selected?: string | null) {
  const inserted = parseInsertedLink(selected ?? '');
  tab.value = inserted.tab;
  url.value = inserted.url;
  initialText.value = inserted.search;
  label.value = inserted.label;
  target.value = null;
  resolved.value = null;
  // the same address as at the last opening: the watcher does not run, its document is read again here (unless
  // still asked for: its answer comes)
  resolve(address.value);
  shown.value = true;
  modal.value!.show();
  nextTick(() => (tab.value === 'document' ? search.value?.focus?.() : urlInput.value?.focus()));
}

function hide() {
  modal.value!.hide();
}

function insert() {
  if (!link.value) {
    return;
  }
  emit('insert', link.value.written, link.value.pending);
  hide();
}

defineExpose({ show });
</script>

<style scoped>
.target {
  margin-top: 0.5rem;
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.written code {
  display: block;
  overflow-wrap: anywhere;
  margin-top: 0.25rem;
}
</style>
