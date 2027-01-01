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

    <p v-if="!articleId || (loaded && !content && !failed)" class="notification is-info">
      {{ $gettext('This page is not written yet.') }}
    </p>
    <p v-else-if="failed" class="notification is-danger">{{ $gettext('The page could not be loaded.') }}</p>
    <p v-else-if="!loaded" class="itinevert-loading">
      <fa-icon icon="circle-notch" spin aria-hidden="true" />
    </p>
    <markdown v-else class="itinevert-content" :content="content" :document-id="articleId" />
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';

import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import { useGlobalProperties } from '@/js/composables/global-properties';
import config from '@/js/config';

/**
 * The Itinévert page: a collaborative article of the wiki, laid out by the members with the layout blocks (cards, tabs,
 * columns) and the modules of the site (the search, the latest outings...: markdown-modules.ts). Its id differs from
 * one environment to another: in the configuration of each backend (vite.config.ts).
 */
const { $language } = useGlobalProperties();

const articleId = config.urls.itinevertArticleId;
const title = ref('');
const content = ref('');
// the request is over, whether the article has a content or not
const loaded = ref(false);
const failed = ref(false);
// the last request: the answer of one asked for another language no longer replaces the article
let requests = 0;

function load() {
  if (!articleId) {
    return;
  }
  const request = ++requests;
  loaded.value = false;
  failed.value = false;
  (c2c.article as DocumentService)
    .getCooked(articleId, $language.current!)
    .then(({ data }) => {
      if (request !== requests) {
        return;
      }
      // the locale cooked in the language asked (getCooked)
      const { cooked } = data as { cooked?: { title?: string | null; description?: string | null } };
      title.value = cooked?.title ?? '';
      content.value = cooked?.description ?? '';
      loaded.value = true;
    })
    .catch(() => {
      if (request === requests) {
        failed.value = true;
        loaded.value = true;
      }
    });
}

load();
// the language changes in place (the language selector)
watch(() => $language.current, load);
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
