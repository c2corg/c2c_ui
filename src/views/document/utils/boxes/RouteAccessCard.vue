<template>
  <section v-if="shown" class="route-access-card no-print" :aria-label="$gettext('Complete the route')">
    <div v-if="linked" class="question is-alone" role="status">
      <p class="has-text-weight-semibold">
        <fa-icon icon="check" class="has-text-success mr-1" />
        <span>{{ $gettext('Access added') }}</span>
      </p>
      <p>
        <translated-parts :message="$gettext('Thank you! %{route} now shows how to get there.')">
          <template #route>
            <router-link :to="{ name: 'route', params: { id: route!.document_id } }">{{ routeTitle }}</router-link>
          </template>
        </translated-parts>
      </p>
    </div>

    <template v-else>
      <div class="question">
        <p class="has-text-weight-semibold">{{ question }}</p>
        <p>{{ reason }}</p>
        <p class="details collaborative">
          <translated-parts
            :message="
              $gettext('A route is a collaborative document, under the %{licence} licence: everyone can complete it.')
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
      </div>

      <div class="content-box">
        <div class="answer">
          <router-link
            :to="{ name: 'waypoint', params: { id: access!.document_id } }"
            target="_blank"
            class="has-text-weight-semibold"
          >
            {{ titleOf(access!) }}
          </router-link>
          <p class="details">{{ describeAccess({ ...access!, distance_km: null }, $gettext) }}</p>
          <p v-if="access!.outings" class="details">
            <fa-icon icon="route" class="mr-1" />
            <span>{{ describeTracks(access!, $ngettext) }}</span>
          </p>

          <div class="actions">
            <button
              type="button"
              class="button is-primary link"
              :class="{ 'is-loading': linking }"
              :disabled="linking"
              @click="link"
            >
              {{ $gettext('Yes, link it') }}
            </button>
            <button
              type="button"
              class="button other-access"
              :aria-expanded="choosing"
              :disabled="linking"
              @click="choosing = !choosing"
            >
              {{ $gettext('Another access') }}
            </button>
          </div>
          <p v-if="failed" class="help is-danger" role="alert">
            {{ $gettext('The access could not be linked. Try again later.') }}
          </p>

          <div v-if="choosing" class="others">
            <button
              v-for="other of others"
              :key="other.document_id"
              type="button"
              class="button is-small other"
              @click="pick(other)"
            >
              {{ titleOf(other) }}
            </button>
            <label class="label" :for="searchId">{{ $gettext('Search for an access') }}</label>
            <input-document
              document-type="waypoint"
              waypoint-type="access"
              :input-id="searchId"
              :placeholder="$gettext('Car park, village, bus stop…')"
              :model-value="null"
              @update:model-value="onPicked"
            />
            <p v-if="notAnAccess" class="help is-danger" role="alert">
              {{ $gettext('This waypoint is not an access.') }}
            </p>
          </div>
        </div>

        <div class="map">
          <lazy-map-view ref="map" :documents="mapDocuments" />
        </div>
      </div>

      <div class="footer">
        <button type="button" class="button not-now" :disabled="linking" @click="notNow">
          {{ $gettext('Not now') }}
        </button>
        <button type="button" class="never-again" :disabled="linking" @click="neverAgain">
          {{ $gettext('Do not ask me again') }}
        </button>
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
// The access its route lacks, asked to the author of a new outing (route-access-question.ts)
import { computed, ref, useTemplateRef, watch } from 'vue';

import { LazyMapView } from '@/components/map/lazy-map-view';
import type { Outing } from '@/js/apis/c2c/schemas';
import { type Access, accessOf, describeAccess, describeTracks } from '@/js/composables/access-suggestions';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { NEAR_METERS, useRouteAccessQuestion } from '@/js/composables/route-access-question';
import { nextUid } from '@/js/uid';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

// one outing: the page gives a key
const props = defineProps<{ outing: Outing }>();

const { $documentUtils, $gettext } = useGlobalProperties();

const { shown, route, accesses, access, nearest, linked, linking, failed, link, choose, notNow, neverAgain } =
  useRouteAccessQuestion(props.outing);

const searchId = `route-access-search-${nextUid()}`;

const titleOf = (one: Access) => one.title || '#' + one.document_id;
const routeTitle = computed(() => (route.value ? $documentUtils.getDocumentTitle(route.value) : ''));

const isNear = computed(() => !!nearest.value && nearest.value.meters <= NEAR_METERS);
const question = computed(() =>
  isNear.value && nearest.value!.end === 'end'
    ? $gettext('Does the route “%{route}” end here?', { route: routeTitle.value })
    : $gettext('Does the route “%{route}” start here?', { route: routeTitle.value })
);
const reason = computed(() => {
  if (!isNear.value) {
    return $gettext('It has no access yet.');
  }
  // to the nearest 10 m: a track is no more precise
  const m = Math.max(10, Math.round(nearest.value!.meters / 10) * 10);
  return nearest.value!.end === 'end'
    ? $gettext('It has no access yet, and your track ends %{m} m from this one.', { m })
    : $gettext('It has no access yet, and your track starts %{m} m from this one.', { m });
});

// another access than the first one
const choosing = ref(false);
const notAnAccess = ref(false);
const others = computed(() => accesses.value.filter((one) => one.document_id !== access.value?.document_id));

function pick(other: Access) {
  choosing.value = false;
  notAnAccess.value = false;
  choose(other);
}

function onPicked(waypoint: C2cDocument | null) {
  if (!waypoint?.document_id) {
    return;
  }
  notAnAccess.value = waypoint.waypoint_type !== 'access';
  if (!notAnAccess.value) {
    pick(
      accesses.value.find((one) => one.document_id === waypoint.document_id) ??
        accessOf(waypoint, $documentUtils.getDocumentTitle(waypoint))
    );
  }
}

const map = useTemplateRef<{ fitMapToDocuments(force?: boolean): unknown }>('map');
const mapDocuments = computed(() => {
  const { document_id, type, locales, activities, geometry } = props.outing;
  return [
    { document_id, type, locales, activities, geometry } as unknown as C2cDocument,
    ...(access.value?.geometry
      ? [{ ...access.value, type: 'w', waypoint_type: 'access' } as unknown as C2cDocument]
      : []),
  ];
});
watch(access, () => void map.value?.fitMapToDocuments?.(true), { flush: 'post' });
</script>

<style scoped>
@import '@/assets/css/media.css';

.route-access-card {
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

.content-box {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 20rem);
  gap: 1rem;
  padding: 0.875rem 1rem;
}

.answer {
  overflow-wrap: anywhere;
}

.details {
  color: var(--app-text-muted);
  font-size: var(--c2c-size-7);
}

.actions,
.others,
.footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.actions {
  padding-top: 0.75rem;
}

.others {
  max-width: 28rem;
  margin-top: 0.75rem;

  & .label,
  & .label + * {
    flex-basis: 100%;
    margin: 0;
  }
}

.map {
  height: 14rem;
}

.footer {
  justify-content: space-between;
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
  .content-box {
    grid-template-columns: minmax(0, 1fr);
  }

  .button,
  .never-again {
    min-height: 44px;
  }
}
</style>
