<template>
  <section class="section drafts-view">
    <html-header :title="$gettext('My drafts')" />
    <div class="container">
      <header class="drafts-header">
        <h1 class="title is-4">{{ $gettext('My drafts') }}</h1>
        <!-- "Waiting for you": nothing is published by itself when the network comes back, the user does it here -->
        <template v-if="queue.pending.length">
          <button
            v-if="offline.online"
            type="button"
            class="button is-small is-primary"
            :disabled="queue.syncing || !queue.ready.length"
            @click="queue.publish()"
          >
            <fa-icon icon="rotate" :spin="queue.syncing" />&nbsp;{{
              queue.syncing ? $gettext('Publishing…') : $gettext('Publish the complete ones')
            }}
          </button>
          <span v-else class="tag is-warning">{{ $gettext('Offline') }}</span>
        </template>
      </header>
      <p class="is-size-7 has-text-grey mb-4">
        {{ $gettext('Outings saved on this device and not published yet.') }}
      </p>

      <!-- signed out: the drafts stay their author's, who must sign in to see them -->
      <div v-if="!$user.isLogged" class="box">
        <p v-if="queue.onDevice">
          {{ $gettext('Outing drafts on this device:') }} {{ queue.onDevice }}.
          {{ $gettext('Sign in to see yours.') }}
        </p>
        <p v-else>{{ $gettext('Sign in to see your drafts.') }}</p>
        <router-link :to="{ name: 'auth', query: { redirect: $route.fullPath } }" class="button is-small mt-3">
          {{ $gettext('Log in') }}
        </router-link>
      </div>

      <div v-else-if="!queue.pending.length" class="has-text-centered empty-state">
        <p class="has-text-weight-semibold">{{ $gettext('No drafts') }}</p>
        <p class="is-size-7 has-text-grey">
          {{ $gettext('In the outing form, Save without publishing keeps the outing here, complete or not.') }}
        </p>
      </div>

      <article v-for="item of drafts" :key="item.id" class="box draft">
        <p>
          <span class="has-text-weight-semibold">{{ item.title }}</span>
          &nbsp;
          <span v-if="item.needsRouteAssoc" class="tag is-warning is-light">{{ $gettext('Route to link') }}</span>
          <span v-else-if="item.missing?.length" class="tag is-light">{{ $gettext('To complete') }}</span>
          <span v-else-if="item.conflict" class="tag is-warning is-light">
            {{ item.freezeReason === 'conflict' ? $gettext('Conflict') : $gettext('To check') }}
          </span>
          <span v-else-if="item.attempts" class="tag is-danger is-light">
            {{ $gettext('Attempts:') }} {{ item.attempts }}
          </span>
          <span v-else class="tag is-success is-light">{{ $gettext('Ready to publish') }}</span>
        </p>
        <p class="is-size-7 has-text-grey">
          <template v-if="item.payload.date_start">{{ formatDate(item.payload.date_start) }} · </template>
          {{ $gettext('Saved on') }} {{ formatDate(item.queuedAt) }}
        </p>
        <!-- the note written in the mountains, to recognize the outing weeks later -->
        <p v-if="item.needsRouteAssoc && item.routeNote" class="is-size-7">
          <em>{{ item.routeNote }}</em>
        </p>
        <p v-if="item.missing?.length" class="is-size-7">
          {{ $gettext('To complete before publishing:') }} {{ item.missing.map((field) => $gettext(field)).join(', ') }}
        </p>
        <!-- a draft forgotten for a month: published or given up, rather than kept forever -->
        <p v-if="isOld(item)" class="is-size-7 has-text-warning-dark">
          {{ $gettext('Saved more than a month ago: publish it, or delete it if you no longer need it.') }}
        </p>
        <!-- the API's own words: a refused outing is fixed only if the user sees what was refused -->
        <p v-if="item.lastError" class="is-size-7 has-text-grey">
          {{ $gettext('Last error:') }} <code>{{ item.lastError }}</code>
        </p>
        <p v-if="item.conflict" class="is-size-7">{{ whyFrozen(item) }}</p>

        <div class="buttons are-small mt-2">
          <router-link
            class="button is-primary"
            :to="{ name: 'outing-add', params: { lang: $language.current }, query: { draft: item.id } }"
          >
            <fa-icon icon="edit" />&nbsp;{{ $gettext('Continue') }}
          </router-link>
          <button
            v-if="item.needsRouteAssoc"
            type="button"
            class="button"
            @click="linking = linking === item.id ? null : item.id"
          >
            <fa-icon icon="link" />&nbsp;{{ $gettext('Link the route') }}
          </button>
          <button v-if="item.conflict" type="button" class="button" :disabled="queue.syncing" @click="retry(item)">
            <fa-icon icon="rotate" />&nbsp;{{ $gettext('Try again') }}
          </button>
          <button v-if="item.conflict" type="button" class="button" @click="queue.download(item)">
            <fa-icon icon="download" />&nbsp;{{ $gettext('Download') }}
          </button>
          <button type="button" class="button is-text" @click="remove(item)">{{ $gettext('Delete') }}</button>
        </div>

        <!-- its route: one saved offline, or a search with a network -->
        <div v-if="linking === item.id" class="route-link-panel">
          <button
            v-for="route of offlineRoutes"
            :key="route.id"
            type="button"
            class="button is-small is-fullwidth is-justify-content-flex-start"
            @click="link(item, route.data!)"
          >
            <fa-icon icon="bookmark" />&nbsp;{{ route.title }}
          </button>
          <input-document v-if="offline.online" document-type="route" @add="link(item, $event)" />
          <p v-else-if="!offlineRoutes.length" class="is-size-7">
            {{ $gettext('No route saved offline: link it once the network is back.') }}
          </p>
        </div>
      </article>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';

import { useGlobalProperties } from '@/js/composables/global-properties';
import { usePullRefresh } from '@/js/composables/pull-refresh';
import { notify } from '@/js/toast';
import type { PendingOuting } from '@/pwa/outing-queue';
import { useOfflineStore } from '@/stores/offline';
import { useOutingQueueStore } from '@/stores/outing-queue';

defineOptions({ name: 'DraftsView' });

// a draft older than that is pointed out: forgotten, most likely
const OLD_AFTER_DAYS = 30;

const { $gettext, $language } = useGlobalProperties();

const offline = useOfflineStore();
const queue = useOutingQueueStore();
// what another tab changed meanwhile
usePullRefresh(() => queue.refresh());

// the latest first
const drafts = computed(() => [...queue.pending].sort((a, b) => b.queuedAt - a.queuedAt));

const isOld = (item: PendingOuting) => Date.now() - item.queuedAt > OLD_AFTER_DAYS * 24 * 3600 * 1000;

const formatDate = (date: string | number) =>
  new Date(date).toLocaleDateString($language.current ?? undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

// the outing whose route is being linked
const linking = ref<string | null>(null);
const offlineRoutes = computed(() =>
  offline.savedDocs.filter((entry) => entry.type === 'route' && entry.mode === 'offline' && entry.data)
);

async function link(item: PendingOuting, route: { document_id?: number }) {
  await queue.attachRoute(item.id, route);
  linking.value = null;
  notify($gettext('Route linked to the draft.'), 'is-success');
}

async function retry(item: PendingOuting) {
  await queue.retry(item.id);
  await queue.publish();
}

async function remove(item: PendingOuting) {
  if (window.confirm($gettext('Delete this draft? It will be lost.'))) {
    await queue.remove(item.id);
  }
}

// why an outing is no longer tried, and what to do. The ambiguous case matters most: it may be on the site already
function whyFrozen(item: PendingOuting) {
  if (item.freezeReason === 'conflict') {
    return $gettext('A linked document changed meanwhile. Check it before publishing again.');
  }
  if (item.freezeReason === 'invalid') {
    return $gettext('Camptocamp refused this outing (reason above). Fix it with Continue, then tap Try again.');
  }
  if (item.ambiguous) {
    return $gettext(
      'Impossible to know whether this outing was published: the connection was lost at the wrong moment. Check on Camptocamp before trying again, so as not to publish it twice.'
    );
  }
  return $gettext('Several attempts failed. Try again later, or give up the outing.');
}
</script>

<style scoped>
.drafts-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;

  .title {
    margin-bottom: 0;
  }
}

.draft {
  margin-bottom: 0.75rem;
}

.route-link-panel {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  margin-top: 0.5rem;
}

.empty-state {
  padding: 2rem 0;
}
</style>
