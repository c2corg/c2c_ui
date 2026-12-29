<template>
  <div ref="root" class="columns" v-infinite-scroll="{ load, disabled: loading || !started, distance: 500 }">
    <!-- first load: grey cards the shape of a feed card, instead of an empty page for seconds on a slow network -->
    <p v-if="showSkeleton" class="is-sr-only" role="status">{{ $gettext('Loading...') }}</p>
    <div v-for="(column, i) of columns" :key="i" :class="'column ' + cssColumnsClass">
      <template v-if="showSkeleton">
        <skeleton-card v-for="n in 2" :key="n" class="feed-card" />
      </template>
      <feed-card v-for="item of column.items" :key="item.id" :item="item" class="feed-card" />
    </div>
    <!-- <loading-notification :promise="promise" /> -->
    <!-- the feed goes on as the page is scrolled (fixed: takes no room among the columns) -->
    <scroll-top-button :over="root" />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import type * as z from 'zod/mini';

import { feedHistoryEntry, isCurrentEntry, saveFeed, takeFeed } from './feed-history';

import FeedCard from '@/components/cards/FeedCard.vue';
import SkeletonCard from '@/components/cards/SkeletonCard.vue';
import ScrollTopButton from '@/components/generics/ScrollTopButton.vue';
import c2c from '@/js/apis/c2c';
import type { feed } from '@/js/apis/c2c/schemas';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { usePullRefresh } from '@/js/composables/pull-refresh';
import vInfiniteScroll from '@/js/directives/infinite-scroll';

// the documents of the feed have more than the schema checks: their summary, figures and images
type FeedItem = z.infer<typeof feed>['feed'][number] & {
  document: Record<string, unknown> & { quality?: string; locales?: { summary?: string | null }[] };
  image1?: unknown;
};
type FeedResponse = { data: { feed: FeedItem[]; pagination_token?: string } };
type Column = { items: FeedItem[]; height: number };

const props = defineProps({
  type: {
    // valid input : personal Default Profile
    type: String,
    required: true,
  },
  hideEmptyDocuments: {
    type: Boolean,
    default: false,
  },
});

const route = useRoute();
const router = useRouter();
const { $language, $user } = useGlobalProperties();

const promise = ref<{ loading?: boolean } | null>(null);
let feedItems: FeedItem[] = [];
let paginationToken: string | undefined;
let endOfFeed = false;
// nothing to load before the feed is mounted: it may be one the back button returns to
const started = ref(false);
let historyEntry = '';
let shownFeed = '';
// of the feed in the window, just before the page is left
let top = 0;
const columns = ref<Column[]>([]);
const cssColumnsClass = ref<string | null>(null);
const root = useTemplateRef<HTMLElement>('root');

const loading = computed(() => (promise.value ? Boolean(promise.value.loading) : false));
const showSkeleton = computed(() => loading.value && columns.value.every((column) => !column.items.length));

function estimateSize(item: FeedItem) {
  const headerSize = 47;
  const titleSize = 29;
  const summarySize = 30;
  const figuresSize = 30;
  const areaSize = 29;
  const footerSize = 38;
  const gallerySize = 223;
  const marginSize = 22;

  let size = headerSize + titleSize + areaSize + footerSize + marginSize;
  const document = item.document;

  if (document.locales?.[0]?.summary) {
    size += summarySize;
  }
  // the figures of the document (it read the figures of window.document, which has none)
  if (document.elevation_max || document.elevation || document.height_diff_up || document.height_diff_difficulties) {
    size += figuresSize;
  }
  if (item.image1 !== null) {
    size += gallerySize;
  }

  return size;
}

function dispatchToColumns(items: FeedItem[]) {
  let destColumn = columns.value[0];

  if (props.hideEmptyDocuments) {
    items = items.filter((item) => item.document.quality !== 'empty');
  }

  for (const item of items) {
    for (const column of columns.value) {
      if (column.height < destColumn.height) {
        destColumn = column;
      }
    }

    destColumn.items.push(item);
    destColumn.height += estimateSize(item);
  }
}

function initializeColumns() {
  const availableWidth = root.value!.clientWidth;
  const cardLargestWidth = 400;

  let columnCount;

  if (availableWidth < 2 * cardLargestWidth) {
    cssColumnsClass.value = 'is-full';
    columnCount = 1;
  } else if (availableWidth < 3 * cardLargestWidth) {
    cssColumnsClass.value = 'is-half';
    columnCount = 2;
  } else if (availableWidth < 4 * cardLargestWidth) {
    cssColumnsClass.value = 'is-one-third';
    columnCount = 3;
  } else if (availableWidth < 5 * cardLargestWidth) {
    cssColumnsClass.value = 'is-one-quarter';
    columnCount = 4;
  } else if (availableWidth < 6 * cardLargestWidth) {
    cssColumnsClass.value = 'is-two-fifths';
    columnCount = 5;
  } else {
    cssColumnsClass.value = 'is-2';
    columnCount = 6;
  }

  columns.value = [];

  for (let i = 0; i < columnCount; i++) {
    columns.value.push({
      items: [],
      height: 0,
    });
  }

  dispatchToColumns(feedItems);
}

function onLoad(response: FeedResponse) {
  paginationToken = response.data.pagination_token;

  for (const item of response.data.feed) {
    feedItems.push(item);
  }

  endOfFeed = response.data.feed.length === 0;

  dispatchToColumns(response.data.feed);
}

function load() {
  if (promise.value && promise.value.loading) {
    return;
  }

  if (endOfFeed) {
    return;
  }

  const params = {
    pl: c2c.getApiLang($language.current ?? undefined),
    token: paginationToken,
    u: route.params.id,
  };

  const getFeed = {
    personal: () => c2c.feed.getPersonalFeed(params),
    default: () => c2c.feed.getDefaultFeed(params),
    profile: () => c2c.feed.getProfileFeed(params),
  }[props.type];

  if (getFeed) {
    const requested = feedOf();
    promise.value = getFeed().then((response) => {
      if (requested !== feedOf()) {
        // for the feed shown before (another type, e.g. the personal feed read from the account): dropped, and the
        // feed shown now loaded
        load();
        return;
      }
      onLoad(response as FeedResponse);
    });
  }
}

// the feed a request is for: the personal one is the account's
const feedOf = () =>
  [props.type, props.type === 'personal' ? $user.id : '', route.fullPath, $language.current].join(' ');

function initialize() {
  historyEntry = feedHistoryEntry();
  shownFeed = feedOf();
  paginationToken = undefined;
  endOfFeed = false;
  feedItems = [];

  initializeColumns();

  load();
}

// back on the page: the feed as it was left, at the same place
function restore() {
  const entry = feedHistoryEntry();
  const snapshot = takeFeed<FeedItem>(entry, feedOf());
  if (!snapshot?.items.length) {
    return false;
  }
  historyEntry = entry;
  shownFeed = snapshot.feed;
  ({ items: feedItems, paginationToken, endOfFeed } = snapshot);
  initializeColumns();

  // the router scrolls to the saved position, but what is above the feed may not be there yet (the announcement of the
  // home page): the feed itself is put back in place, and the browser holds it when the rest comes. Safari may not
  // (no scroll anchoring): the saved position is then right once all is there
  if (window.CSS?.supports?.('overflow-anchor', 'auto')) {
    requestAnimationFrame(() => {
      if (root.value) {
        window.scrollBy({ top: root.value.getBoundingClientRect().top - snapshot.top, behavior: 'instant' });
      }
    });
  }
  return true;
}

// the page is left: nothing to keep when the feed goes without a navigation (the dashboard of the home page)
function save() {
  if (isCurrentEntry(historyEntry)) {
    return;
  }
  saveFeed(historyEntry, {
    feed: shownFeed,
    // a copy: a page still loading must not be added without its token
    items: [...feedItems],
    paginationToken,
    endOfFeed,
    top,
  });
}

function restoreOrInitialize() {
  if (!restore()) {
    initialize();
  }
}

// another feed, or another history entry of the page
watch(feedOf, () => {
  save();
  restoreOrInitialize();
});
// the latest items, from the start
usePullRefresh(() => {
  initialize();
  return promise.value;
});

// not when unmounted: what is above the feed has already changed for the next page (the ad of the top)
const removeNavigationGuard = router.beforeResolve(() => {
  top = root.value?.getBoundingClientRect().top ?? 0;
});

onMounted(() => {
  window.addEventListener('resize', initializeColumns);
  restoreOrInitialize();
  started.value = true;
});

onBeforeUnmount(() => {
  removeNavigationGuard();
  window.removeEventListener('resize', initializeColumns);
  save();
});
</script>

<style scoped>
.feed-card {
  margin-bottom: 1.5rem;
}
</style>
