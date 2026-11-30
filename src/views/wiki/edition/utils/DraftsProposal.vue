<template>
  <!-- The drafts of the device this new outing may be (src/stores/outing-queue.ts): continued rather than written
       twice. From a route's page, only the drafts of that route, and those saved without a route, which get it -->
  <div v-if="shown.length && !dismissed" class="notification is-info is-light drafts-proposal">
    <p class="has-text-weight-semibold mb-2">{{ $gettext('Outings in progress on this device:') }}</p>
    <ul>
      <li v-for="proposal of shown" :key="proposal.item.id" class="draft-row">
        <span class="draft-text">
          <span class="has-text-weight-semibold">{{ proposal.item.title }}</span>
          <span v-if="proposal.item.payload.date_start" class="is-size-7">
            · {{ formatDate(proposal.item.payload.date_start) }}
          </span>
          <em v-if="proposal.item.routeNote" class="is-size-7"> · {{ proposal.item.routeNote }}</em>
        </span>
        <router-link :to="proposal.to" class="button is-small is-info">
          {{ proposal.addsRoute ? $gettext('Continue with this route') : $gettext('Continue') }}
        </router-link>
      </li>
    </ul>
    <p class="mt-2 proposal-footer">
      <router-link v-if="proposals.length > shown.length" :to="{ name: 'drafts' }">
        {{ $gettext('See all my drafts') }} ({{ proposals.length }})
      </router-link>
      <button type="button" class="button is-small is-text" @click="dismissed = true">
        {{ $gettext('Start a new outing') }}
      </button>
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { type RouteLocationRaw, useRoute } from 'vue-router';

import { formatDay } from '@/js/calendar-date';
import { useGlobalProperties } from '@/js/composables/global-properties';
import type { PendingOuting } from '@/pwa/outing-queue';
import { useOutingQueueStore } from '@/stores/outing-queue';

// a few at most: people keep few drafts, the drafts page lists them all
const MAX_SHOWN = 3;

const { $documentUtils, $language } = useGlobalProperties();
const route = useRoute();
const queue = useOutingQueueStore();
const dismissed = ref(false);

interface Proposal {
  item: PendingOuting;
  to: RouteLocationRaw;
  // a draft without a route, continued from a route's page: it gets that route
  addsRoute: boolean;
}

const proposals = computed<Proposal[]>(() => {
  // the documents the new outing starts from (?r=, ?w=...): only a route's page has drafts worth proposing
  const letters = Object.keys(route.query).filter((letter) => $documentUtils.getDocumentType(letter));
  if (letters.some((letter) => letter !== 'r')) {
    return [];
  }
  const routeId = route.query.r ? Number(route.query.r) : null;
  const lang = route.params.lang;

  return [...queue.pending]
    .sort((a, b) => b.queuedAt - a.queuedAt)
    .flatMap((item) => {
      const routes = item.payload.associations?.routes ?? [];
      const ofRoute = routeId !== null && routes.some((r) => r.document_id === routeId);
      const addsRoute = routeId !== null && !routes.length;
      if (routeId !== null && !ofRoute && !addsRoute) {
        return [];
      }
      const query = addsRoute ? { draft: item.id, r: String(routeId) } : { draft: item.id };
      return [{ item, addsRoute, to: { name: 'outing-add', params: { lang }, query } }];
    });
});

const shown = computed(() => proposals.value.slice(0, MAX_SHOWN));

const formatDate = (date: string) =>
  formatDay(date, $language.current ?? undefined, { day: 'numeric', month: 'short' });
</script>

<style scoped>
.drafts-proposal ul {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.draft-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.draft-text {
  min-width: 0;
  overflow-wrap: anywhere;
}

.proposal-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}
</style>
