<template>
  <div class="hut-access is-size-7">
    <p v-if="state === 'loading'" class="has-text-grey" role="status" v-translate>Loading...</p>
    <div v-else-if="text" :lang="text.lang"><markdown :content="text.html" /></div>
    <p v-else-if="state === 'failed'" class="has-text-danger" role="alert" v-translate>
      The description could not be loaded.
    </p>
    <p v-else class="has-text-grey" v-translate>This hut has no access description.</p>
  </div>
</template>

<script setup lang="ts">
// The access description of a hut, in the language of the user, or in the first other one that has it
import { ref, shallowRef } from 'vue';

import Markdown from '@/components/generics/Markdown.vue';
import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import { useGlobalProperties } from '@/js/composables/global-properties';

const props = defineProps<{ documentId: number }>();

const { $language } = useGlobalProperties();

const state = ref<'loading' | 'loaded' | 'failed'>('loading');
const text = shallowRef<{ lang: string; html: string } | null>(null);

interface CookedHut {
  cooked?: { lang: string; access?: string | null };
  available_langs?: string[] | null;
}

async function getHut(lang: string) {
  return (await (c2c.waypoint as DocumentService).getCooked(props.documentId, lang)).data as CookedHut;
}

/** Sets the text if the hut has one in this language */
function showAccess({ cooked }: CookedHut) {
  if (cooked?.access) {
    text.value = { lang: cooked.lang, html: cooked.access };
  }
}

async function load() {
  try {
    const hut = await getHut($language.current!);
    showAccess(hut);
    const others = (hut.available_langs ?? []).filter((lang) => lang !== hut.cooked?.lang);
    // one at a time: most huts have few languages, and the first one with a text is enough
    while (!text.value && others.length) {
      showAccess(await getHut(others.shift()!));
    }
    state.value = 'loaded';
  } catch {
    state.value = 'failed';
  }
}

load();
</script>

<style scoped>
.hut-access {
  max-height: 20rem;
  overflow-y: auto;
  overflow-wrap: anywhere;
}
</style>
