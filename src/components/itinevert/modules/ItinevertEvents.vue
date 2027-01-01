<template>
  <div class="itinevert-events">
    <ul v-if="topics.length" class="itinevert-events-list">
      <li v-for="topic of topics" :key="topic.id" class="itinevert-event">
        <a :href="forum.topicUrl(topic)">{{ topic.title }}</a>
        <span class="itinevert-event-date">{{ formatDay(topic.created_at) }}</span>
      </li>
    </ul>
    <p v-else-if="loaded" class="itinevert-events-none">
      {{ $gettext('No event announced on the forum at the moment.') }}
    </p>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref, shallowRef } from 'vue';

import forum, { type TaggedTopic } from '@/js/apis/forum';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { ITINEVERT_EVENTS_TAG } from '@/js/itinevert-landing';

/** The module `events` of the texts (markdown-modules.ts): the latest topics of the forum with a tag */
const props = defineProps({
  count: { type: Number, default: 3 },
  tag: { type: String, default: ITINEVERT_EVENTS_TAG },
});

const { $language } = useGlobalProperties();
const topics = shallowRef<TaggedTopic[]>([]);
const loaded = ref(false);

function formatDay(day: string): string {
  return new Date(day).toLocaleDateString($language.current?.replace('_', '-') ?? undefined, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

onMounted(() => {
  forum
    .getTaggedTopics(props.tag)
    .then((found) => (topics.value = found.slice(0, props.count)))
    // the forum away: nothing to show
    .catch(() => (topics.value = []))
    .finally(() => (loaded.value = true));
});
</script>

<style scoped>
.itinevert-events-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(14rem, 100%), 1fr));
  gap: 0.75rem;
  margin: 0 0 1rem !important;
  list-style: none !important;
}

.itinevert-event {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  padding: 0.75rem 1rem;
  border-top: 0.4rem solid var(--c2c-secondary);
  border-radius: var(--c2c-radius, 6px);
  background: var(--c2c-white);
  box-shadow: 0 1px 3px rgb(0 0 0 / 12%);

  a {
    font-weight: 600;
  }
}

.itinevert-event-date {
  font-size: 0.9rem;
}
</style>
