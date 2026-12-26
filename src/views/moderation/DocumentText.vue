<template>
  <div class="document-text is-size-7">
    <p v-if="state === 'loading'" class="has-text-grey" role="status" v-translate>Loading...</p>
    <template v-else-if="text">
      <div ref="box" class="text" :class="{ 'is-clamped': !expanded, 'is-faded': !expanded && isLong }">
        <div ref="content" class="text-content" :lang="text.lang"><markdown :content="text.html" /></div>
      </div>
      <button
        v-if="isLong"
        type="button"
        class="button is-small mt-2 show-more"
        :aria-expanded="expanded"
        @click="expanded = !expanded"
      >
        {{ expanded ? $gettext('Show less') : $gettext('Show more') }}
      </button>
    </template>
    <p v-else-if="state === 'failed'" class="has-text-danger" role="alert" v-translate>
      The description could not be loaded.
    </p>
    <p v-else-if="documentType === 'r'" class="has-text-grey" v-translate>This route has no description.</p>
    <p v-else class="has-text-grey" v-translate>This hut has no access description.</p>
  </div>
</template>

<script setup lang="ts">
// What tells where a route or a hut starts from: the description of the route, the access description of the hut. In
// the language of the user, or in the first other one that has it; its start, the rest when asked
import { onBeforeUnmount, ref, shallowRef, useTemplateRef, watch } from 'vue';

import Markdown from '@/components/generics/Markdown.vue';
import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import { useGlobalProperties } from '@/js/composables/global-properties';

const props = defineProps<{ documentId: number; documentType: string; shown: boolean }>();

const { $gettext, $language } = useGlobalProperties();

const state = ref<'loading' | 'loaded' | 'failed'>('loading');
const text = shallowRef<{ lang: string; html: string } | null>(null);

interface CookedDocument {
  cooked?: { lang: string; description?: string | null; access?: string | null };
  available_langs?: string[] | null;
}

async function getDocument(lang: string) {
  const service = (props.documentType === 'r' ? c2c.route : c2c.waypoint) as DocumentService;
  return (await service.getCooked(props.documentId, lang)).data as CookedDocument;
}

/** Sets the text if the document has one in this language */
function showText({ cooked }: CookedDocument) {
  const html = props.documentType === 'r' ? cooked?.description : cooked?.access;
  if (cooked && html) {
    text.value = { lang: cooked.lang, html };
  }
}

async function load() {
  try {
    const document = await getDocument($language.current!);
    showText(document);
    const others = (document.available_langs ?? []).filter((lang) => lang !== document.cooked?.lang);
    // one at a time: most documents have few languages, and the first one with a text is enough
    while (!text.value && others.length) {
      showText(await getDocument(others.shift()!));
    }
    state.value = 'loaded';
  } catch {
    state.value = 'failed';
  }
}

load();

// closed and opened again: another try
watch(
  () => props.shown,
  (shown) => {
    if (shown && state.value === 'failed') {
      state.value = 'loading';
      load();
    }
  }
);

// longer than what is shown of it: measured again when its images load, or when the card changes its width
const expanded = ref(false);
const isLong = ref(false);
const box = useTemplateRef<HTMLElement>('box');
const content = useTemplateRef<HTMLElement>('content');

const observer = new ResizeObserver(() => {
  // no height once hidden; all of it is shown once expanded
  if (box.value?.clientHeight && !expanded.value) {
    isLong.value = box.value.scrollHeight > box.value.clientHeight + 1;
  }
});
watch(content, (element) => {
  observer.disconnect();
  if (element) {
    observer.observe(element);
  }
});
onBeforeUnmount(() => observer.disconnect());
</script>

<style scoped>
.document-text {
  overflow-wrap: anywhere;
}

/* 8 lines */
.is-clamped {
  max-height: 12em;
  overflow: hidden;
}

.is-faded {
  mask-image: linear-gradient(to bottom, black 65%, transparent);
}

/* as high as its floating images */
.text-content {
  display: flow-root;
}

/* the headings of a page would take most of the lines shown (!important: as in Markdown.vue) */
.document-text .text-content :deep(.markdown-content :is(h1, h2, h3, h4, h5, h6)) {
  margin: 0.5em 0 0.25em !important;
  padding: 0;
  border: 0;
  font-size: 1.1em !important;
}
</style>
