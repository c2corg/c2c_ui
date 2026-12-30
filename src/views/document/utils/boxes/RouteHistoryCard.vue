<template>
  <route-question-card
    v-if="shown"
    class="route-history-card"
    :thanks="done"
    :saving="saving"
    @not-now="notNow"
    @never-again="neverAgain"
  >
    <template #thanks>
      <p class="has-text-weight-semibold">
        <fa-icon icon="check" class="has-text-success mr-1" />
        <span>{{ $gettext('History added') }}</span>
      </p>
      <p>
        <translated-parts :message="$gettext('Thank you! %{route} now has its history.')">
          <template #route>
            <router-link :to="{ name: 'route', params: { id: route!.document_id } }">{{ routeTitle }}</router-link>
          </template>
        </translated-parts>
      </p>
    </template>

    <template #question>
      <p class="has-text-weight-semibold">{{ $gettext('Do you know who opened this route, and when?') }}</p>
      <p>
        <translated-parts :message="$gettext('%{route} has no history yet.')">
          <template #route>
            <router-link :to="{ name: 'route', params: { id: route!.document_id } }" target="_blank">{{
              routeTitle
            }}</router-link>
          </template>
        </translated-parts>
      </p>
    </template>

    <div class="content-box">
      <label class="label" :for="textId">
        {{ $gettext('Route history (%{language})', { language: $gettext(language, 'langs') }) }}
      </label>
      <textarea
        :id="textId"
        v-model="text"
        class="textarea"
        rows="3"
        maxlength="2000"
        :lang="language"
        :placeholder="$gettext('For example: first ascent on 8 August 1786, Jacques Balmat and Michel Paccard')"
        :disabled="saving"
      />
      <p class="details">
        <translated-parts
          :message="
            $gettext(
              'The text is published on the route, under the %{licence} licence. Use your own words: do not copy a guidebook.'
            )
          "
        >
          <template #licence>
            <a
              :href="'https://creativecommons.org/licenses/by-sa/3.0/deed.' + $language.current"
              target="_blank"
              rel="noopener"
              >CC BY-SA</a
            >
          </template>
        </translated-parts>
      </p>

      <div class="actions">
        <button
          type="button"
          class="button is-primary add"
          :class="{ 'is-loading': saving }"
          :disabled="saving || !text.trim() || failure === 'written'"
          @click="add($gettext('History added from the page of an outing'))"
        >
          {{ $gettext('Add to the route') }}
        </button>
        <button type="button" class="button do-not-know" :disabled="saving" @click="doNotKnow">
          {{ $gettext('I do not know') }}
        </button>
      </div>
      <p v-if="failure" class="help is-danger" role="alert">
        {{
          failure === 'written'
            ? $gettext('Someone else wrote the history of this route meanwhile. Yours is not saved.')
            : $gettext('The history could not be added. Try again later.')
        }}
      </p>
    </div>
  </route-question-card>
</template>

<script setup lang="ts">
// The history its route lacks, asked to the author of a new outing (route-history-question.ts)
import { computed } from 'vue';

import RouteQuestionCard from './RouteQuestionCard.vue';

import type { Outing } from '@/js/apis/c2c/schemas';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { useRouteHistoryQuestion } from '@/js/composables/route-history-question';
import { nextUid } from '@/js/uid';

// one outing: the page gives a key
const props = defineProps<{ outing: Outing }>();

const { $documentUtils, $gettext, $language } = useGlobalProperties();

const { shown, route, language, text, saving, done, failure, add, doNotKnow, notNow, neverAgain } =
  useRouteHistoryQuestion(props.outing, $language.current ?? 'fr');

const textId = `route-history-${nextUid()}`;
const routeTitle = computed(() => (route.value ? $documentUtils.getDocumentTitle(route.value) : ''));
</script>

<style scoped>
@import '@/assets/css/media.css';

.content-box {
  padding: 0.875rem 1rem;
}

.details {
  margin-top: 0.375rem;
  color: var(--app-text-muted);
  font-size: var(--c2c-size-7);
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 0.75rem;
}

@media screen and (--c2c-mobile) {
  .actions .button {
    width: 100%;
  }
}
</style>
