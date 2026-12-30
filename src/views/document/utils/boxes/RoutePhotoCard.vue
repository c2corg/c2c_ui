<template>
  <route-question-card
    v-if="shown"
    class="route-photo-card"
    :thanks="done"
    :saving="saving"
    @not-now="notNow"
    @never-again="neverAgain"
  >
    <template #thanks>
      <p class="has-text-weight-semibold">
        <fa-icon icon="check" class="has-text-success mr-1" />
        <span>{{ $gettext('Photo added') }}</span>
      </p>
      <p>
        <translated-parts :message="$gettext('Thank you! %{route} now has a photo.')">
          <template #route>
            <router-link :to="{ name: 'route', params: { id: route!.document_id } }">{{ routeTitle }}</router-link>
          </template>
        </translated-parts>
      </p>
    </template>

    <template #question>
      <p :id="questionId" class="has-text-weight-semibold">
        {{ $gettext('Which of your photos shows the route best?') }}
      </p>
      <p>{{ $gettext('“%{route}” has no photo yet.', { route: routeTitle }) }}</p>
      <p class="advice">
        {{
          $gettext('Useful photos: the whole route, its start, a key passage, the descent. Choose one without people.')
        }}
      </p>
    </template>

    <div class="photos" role="radiogroup" :aria-labelledby="questionId">
      <label v-for="(one, index) of photos" :key="one.document_id" class="photo">
        <input
          v-model="chosen"
          type="radio"
          :name="questionId"
          :value="one.document_id"
          :disabled="saving || !!placed"
          @change="failure = null"
        />
        <thumbnail :img="one" size="MI" :alt="titleOf(one, index)" :title="titleOf(one, index)" loading="lazy" />
        <span class="mark"><fa-icon icon="check" /></span>
      </label>
    </div>

    <div class="content-box">
      <p v-if="photo?.image_type === 'collaborative'" class="details">
        {{ $gettext('This photo is already under the %{licence} licence.', { licence: 'CC BY-SA' }) }}
      </p>
      <fieldset v-else-if="photo" class="licences" :disabled="saving">
        <legend class="has-text-weight-semibold">{{ $gettext('Licence of the photo') }}</legend>
        <label>
          <input v-model="licence" type="radio" :name="licenceName" value="collaborative" />
          <span>
            {{ $filters.uppercaseFirstLetter($gettext('collaborative', 'image_types')) }} (CC BY-SA)
            <span class="details">
              {{
                $gettext(
                  'As the route: everyone can reuse and adapt the photo, naming its author. You cannot change it back.'
                )
              }}
            </span>
          </span>
        </label>
        <label>
          <input v-model="licence" type="radio" :name="licenceName" value="personal" />
          <span>
            {{ $filters.uppercaseFirstLetter($gettext('personal', 'image_types')) }} (CC BY-NC-ND)
            <span class="details">
              {{ $gettext('The photo can be shared as it is, naming its author, and not for commercial use.') }}
            </span>
          </span>
        </label>
      </fieldset>

      <div class="actions">
        <button
          type="button"
          class="button is-primary add"
          :class="{ 'is-loading': saving }"
          :disabled="saving || !photo"
          @click="add($gettext('Licence changed when the photo was added to a route'))"
        >
          {{ $gettext('Add this photo to the route') }}
        </button>
        <button v-if="!placed" type="button" class="button no-good" :disabled="saving" @click="noGoodPhoto">
          {{ $gettext('I have no good photo') }}
        </button>
      </div>
      <p v-if="failure" class="help is-danger" role="alert">{{ failureText }}</p>
    </div>
  </route-question-card>
</template>

<script setup lang="ts">
// The photo its route lacks, asked to the author of a new outing (route-photo-question.ts)
import { computed, watch } from 'vue';

import RouteQuestionCard from './RouteQuestionCard.vue';

import type { Outing } from '@/js/apis/c2c/schemas';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { type Photo, useRoutePhotoQuestion } from '@/js/composables/route-photo-question';
import { nextUid } from '@/js/uid';

// one outing: the page gives a key
const props = defineProps<{ outing: Outing }>();
// whether the question is asked, answered or not; null while it is not known
const emit = defineEmits<{ asked: [asked: boolean | null] }>();

const { $documentUtils, $gettext } = useGlobalProperties();

const {
  shown,
  asked,
  route,
  photos,
  chosen,
  photo,
  licence,
  saving,
  placed,
  done,
  failure,
  add,
  noGoodPhoto,
  notNow,
  neverAgain,
} = useRoutePhotoQuestion(props.outing);
watch(asked, (now) => emit('asked', now), { immediate: true });

const questionId = `route-photo-${nextUid()}`;
const licenceName = `${questionId}-licence`;

const routeTitle = computed(() => (route.value ? $documentUtils.getDocumentTitle(route.value) : ''));
const titleOf = (one: Photo, index: number) =>
  one.locales?.[0]?.title || $gettext('Photo %{number}', { number: index + 1 });

const failureText = computed(() => {
  switch (failure.value) {
    case 'not_yours':
      return $gettext('Someone else added this photo: choose one of yours.');
    case 'licence':
      return $gettext('The photo is on the route, but its licence could not be changed. Try again later.');
    default:
      return $gettext('The photo could not be added. Try again later.');
  }
});
</script>

<style scoped>
@import '@/assets/css/media.css';

.details {
  color: var(--app-text-muted);
  font-size: var(--c2c-size-7);
}

.photos {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(8rem, 1fr));
  gap: 0.625rem;
  max-height: 17rem;
  overflow-y: auto;
  padding: 0.875rem 1rem 0.25rem;
}

.photo {
  position: relative;
  aspect-ratio: 3 / 2;
  border: 3px solid transparent;
  border-radius: var(--c2c-radius);
  overflow: hidden;
  cursor: pointer;

  & input {
    position: absolute;
    opacity: 0;
  }

  & :deep(img) {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  &:has(input:checked) {
    border-color: var(--c2c-primary);
  }

  &:has(input:focus-visible) {
    outline: 2px solid var(--c2c-primary-text);
  }

  &:has(input:disabled) {
    cursor: default;
  }
}

.mark {
  display: none;
  position: absolute;
  top: 0.25rem;
  right: 0.25rem;
  align-items: center;
  justify-content: center;
  width: 1.5rem;
  height: 1.5rem;
  border-radius: 50%;
  background: var(--c2c-primary);
  color: var(--c2c-white);
  font-size: var(--c2c-size-7);

  .photo:has(input:checked) & {
    display: flex;
  }
}

.content-box {
  padding: 0.625rem 1rem 0.875rem;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 0.75rem;
}

.licences label {
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
  padding: 0.25rem 0;
  cursor: pointer;

  & .details {
    display: block;
  }
}

@media screen and (--c2c-mobile) {
  .photos {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.5rem;
  }

  .actions .button {
    width: 100%;
  }
}
</style>
