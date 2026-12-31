<template>
  <section class="route-question-card no-print" :aria-label="$gettext('Complete the route')">
    <div v-if="thanks" class="question is-alone" role="status">
      <slot name="thanks" />
    </div>

    <template v-else>
      <div class="question">
        <slot name="question" />
      </div>

      <slot />

      <div v-if="!busy" class="footer">
        <button type="button" class="button not-now" :disabled="saving" @click="$emit('not-now')">
          {{ $gettext('Not now') }}
        </button>
        <button type="button" class="never-again" :disabled="saving" @click="$emit('never-again')">
          {{ $gettext('Do not ask me again') }}
        </button>
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
// The frame of a question on the route of a new outing: RouteAccessCard.vue, RoutePhotoCard.vue
defineProps<{
  /** Answered: only the thanks */
  thanks: boolean;
  /** The answer is being saved: no other one meanwhile */
  saving: boolean;
  /** A form is open in the card, with its own buttons */
  busy?: boolean;
}>();
defineEmits<{ 'not-now': []; 'never-again': [] }>();
</script>

<style scoped>
@import '@/assets/css/media.css';

.route-question-card {
  margin-bottom: 1.5rem;
  border: 1px solid var(--app-border);
  border-radius: var(--c2c-radius);
  background: var(--app-surface);
  color: var(--c2c-text);
}

.question {
  /* the card does not clip it: the results of the search go over its edge */
  border-radius: var(--c2c-radius) var(--c2c-radius) 0 0;
  padding: 0.75rem 1rem;
  background: var(--app-accent-background);
  overflow-wrap: anywhere;

  &.is-alone {
    border-radius: var(--c2c-radius);
  }
}

.footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  border-top: 1px solid var(--app-border);
  padding: 0.625rem 1rem;
}

.never-again {
  border: 0;
  background: none;
  color: var(--app-text-muted);
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
}

@media screen and (--c2c-mobile) {
  .route-question-card :deep(.button),
  .never-again {
    min-height: 44px;
  }
}
</style>
