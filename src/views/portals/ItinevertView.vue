<template>
  <div class="section itinevert-page">
    <html-header :title="title || $gettext('Itinévert')" />

    <header class="itinevert-hero">
      <img class="itinevert-logo" src="@/assets/img/logo_itinévert_orange.svg" alt="Itinévert" />
      <h1 class="title is-3">{{ title || $gettext('Itinévert: soft mobility, ready to go') }}</h1>
      <router-link
        v-if="articleId"
        :to="{ name: 'article-edit', params: { id: articleId, lang: $language.current } }"
        class="itinevert-edit"
      >
        <fa-icon icon="edit" aria-hidden="true" />
        <span>{{ $gettext('Edit this page') }}</span>
      </router-link>
    </header>

    <p v-if="!articleId" class="notification is-info">
      {{
        $gettext(
          'Draft of the page: once written in a collaborative article of the wiki, the members change its texts, its cards and their order.'
        )
      }}
    </p>

    <p v-if="failed" class="notification is-danger">{{ $gettext('The page could not be loaded.') }}</p>
    <p v-else-if="!content" class="itinevert-loading">
      <fa-icon icon="circle-notch" spin aria-hidden="true" />
    </p>
    <markdown v-else class="itinevert-content" :content="content" :document-id="articleId ?? undefined" />
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';

import draft from './itinevert-page.fr.md?raw';

import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { ITINEVERT_PAGE_ARTICLE_ID } from '@/js/itinevert-landing';

/**
 * The Itinévert page: a collaborative article of the wiki, laid out by the members with the layout blocks (cards, tabs,
 * columns) and the modules of the site (the search, the latest outings...: markdown-modules.ts). Until the article is
 * written, its draft (itinevert-page.fr.md), cooked by the API.
 */
const { $language } = useGlobalProperties();

const articleId: number | null = ITINEVERT_PAGE_ARTICLE_ID;
const title = ref('');
const content = ref('');
const failed = ref(false);

if (articleId) {
  (c2c.article as DocumentService)
    .getCooked(articleId, $language.current!)
    .then(({ data }) => {
      // the locale cooked in the language asked (getCooked)
      const { cooked } = data as { cooked?: { title?: string | null; description?: string | null } };
      title.value = cooked?.title ?? '';
      content.value = cooked?.description ?? '';
    })
    .catch(() => (failed.value = true));
} else {
  c2c
    .cooker({ description: draft })
    .then(({ data }) => {
      content.value = (data as { description?: string }).description ?? '';
    })
    .catch(() => (failed.value = true));
}
</script>

<style scoped>
.itinevert-page {
  max-width: 80rem;
  margin: 0 auto;
}

.itinevert-hero {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 1rem 1.5rem;
  margin-bottom: 1rem;

  .title {
    flex: 1;
    margin-bottom: 0;
  }
}

.itinevert-logo {
  width: 6rem;
  flex-shrink: 0;
}

.itinevert-edit {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}

.itinevert-loading {
  font-size: 2rem;
  text-align: center;
}

.itinevert-content {
  font-size: 1.05rem;
}
</style>
