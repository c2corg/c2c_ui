<template>
  <div class="box missing-access">
    <p>
      <icon-waypoint-type v-if="document.waypoint_type" :waypoint-type="document.waypoint_type" fixed-width />
      <icon-document v-else :document-type="letterToDocumentType[document.document_type]" fixed-width />
      <router-link :to="documentRoute(document.document_type, document.document_id)" class="has-text-weight-semibold">
        {{ documentTitle($documentUtils, document) }}
      </router-link>
    </p>
    <p class="is-size-7 mt-1 details">
      <activities-icons v-if="document.activities?.length" :activities="document.activities" class="mr-2" />
      <span class="has-text-grey">{{ uses }}</span>
      <span v-for="area of document.areas" :key="area.document_id" class="tag is-light ml-1">{{ area.title }}</span>
    </p>

    <div v-if="dismissal" class="mt-3 row dismissal">
      <p class="row-text is-size-7">
        <fa-icon icon="ban" class="mr-1" />
        <span v-translate>No access needed</span>
        <template v-if="dismissal.reason">: {{ dismissal.reason }}</template>
        <template v-if="dismissal.by">
          · <contributor-link :contributor="dismissal.by" />, {{ $dateUtils.toLocalizedString(dismissal.at!, 'll') }}
        </template>
      </p>
      <button
        type="button"
        class="button is-small row-action restore"
        :class="{ 'is-loading': busy === 'dismissal' }"
        :disabled="busy !== null"
        @click="restore"
      >
        {{ $gettext('Undo') }}
      </button>
    </div>

    <template v-else>
      <ul class="mt-3 accesses">
        <li
          v-for="access of accesses"
          :key="access.document_id"
          class="access row"
          :class="{ linked: isLinked(access) }"
        >
          <div class="row-text">
            <fa-icon
              v-if="isLinked(access)"
              icon="check"
              fixed-width
              class="has-text-success"
              :title="$gettext('Linked')"
            />
            <icon-waypoint-type v-else waypoint-type="access" fixed-width />
            <router-link :to="documentRoute('w', access.document_id)">
              {{ access.title || '#' + access.document_id }}
            </router-link>
            <p class="is-size-7 has-text-grey row-details">{{ describe(access) }}</p>
            <p v-if="access.outings" class="is-size-7 row-details from-tracks">
              <fa-icon icon="route" class="mr-1" />
              <span>{{
                $ngettext(
                  'The track of %{n} outing starts or ends nearby',
                  'The tracks of %{n} outings start or end nearby',
                  access.outings
                )
              }}</span>
            </p>
            <p v-if="access.access_of" class="is-size-7 row-details access-of">
              <translated-parts :message="$gettext('Access of %{waypoint}')">
                <template #waypoint>
                  <icon-waypoint-type :waypoint-type="access.access_of.waypoint_type" />&nbsp;<router-link
                    :to="documentRoute('w', access.access_of.document_id)"
                    >{{ access.access_of.title || '#' + access.access_of.document_id }}</router-link
                  >
                </template>
              </translated-parts>
            </p>
          </div>
          <span
            v-if="linkedByOthers.has(access.document_id)"
            class="row-action is-size-7 has-text-grey has-text-centered already-linked"
            v-translate
          >
            Already linked
          </span>
          <button
            v-else-if="isLinked(access)"
            type="button"
            class="button is-small row-action unlink"
            :class="{ 'is-loading': busy === access.document_id }"
            :disabled="busy !== null"
            @click="unlink(access)"
          >
            {{ $gettext('Undo') }}
          </button>
          <button
            v-else
            type="button"
            class="button is-small is-primary row-action link"
            :class="{ 'is-loading': busy === access.document_id }"
            :disabled="busy !== null"
            @click="link(access)"
          >
            <fa-icon icon="link" class="mr-1" />
            <span v-translate>Link</span>
          </button>
        </li>
      </ul>
      <div v-if="tracksWithoutAccess.length && !linked.size" class="to-create">
        <p>
          <fa-icon icon="route" class="mr-1" />
          <strong v-translate>An access may need to be created</strong>
        </p>
        <p class="is-size-7">
          {{ $gettext('No track of the outings starts or ends within 1 km of an access. See where they start:') }}
        </p>
        <ul class="is-size-7 outings">
          <li v-for="outing of tracksWithoutAccess" :key="outing.document_id">
            <router-link :to="documentRoute('o', outing.document_id)" target="_blank">
              {{ outing.title || '#' + outing.document_id }}
            </router-link>
            <span v-if="outing.date_start" class="outing-date"> · {{ outingDates(outing) }}</span>
          </li>
        </ul>
        <add-link
          document-type="waypoint"
          :query="{ waypoint_type: 'access' }"
          target="_blank"
          class="button is-small mt-2 create-access"
        >
          <fa-icon icon="plus" class="mr-1" />
          <span v-translate>Create the access</span>
        </add-link>
      </div>
      <button v-if="hiddenCount" type="button" class="button is-small mb-3 more-accesses" @click="allShown = true">
        <fa-icon icon="plus" class="mr-1" />
        <span>{{ $ngettext('%{n} more access', '%{n} more accesses', hiddenCount) }}</span>
      </button>
      <p v-if="!accesses.length" class="mt-3 is-size-7 has-text-grey" v-translate>No access within 20 km.</p>
    </template>

    <!-- always the same buttons at the same place: what they open comes under them -->
    <div class="card-actions">
      <button
        v-if="!dismissal"
        type="button"
        class="button is-small search-access"
        :aria-expanded="searching"
        @click="searching = !searching"
      >
        <fa-icon icon="search" class="mr-1" />
        <span v-translate>Another access</span>
      </button>
      <button
        v-if="document.geometry"
        type="button"
        class="button is-small show-map"
        :aria-expanded="mapShown"
        @click="mapShown = !mapShown"
      >
        <fa-icon icon="map" class="mr-1" />
        <span>{{ $gettext('Map') }}</span>
      </button>
      <button
        v-if="!dismissal"
        type="button"
        class="button is-small dismiss"
        :disabled="busy !== null || linked.size > 0"
        :aria-expanded="dismissing"
        @click="dismissing = !dismissing"
      >
        <fa-icon icon="ban" class="mr-1" />
        <span v-translate>No access needed</span>
      </button>
      <button
        type="button"
        class="button is-small show-description"
        :aria-expanded="!!descriptionShown"
        @click="descriptionShown = !descriptionShown"
      >
        <fa-icon icon="file-lines" class="mr-1" />
        <span>
          {{
            document.document_type === 'r'
              ? $filters.uppercaseFirstLetter($gettext('description'))
              : $gettext('Access description')
          }}
        </span>
      </button>
    </div>

    <p v-if="failed" class="help is-danger failed" role="alert" v-translate>The change could not be saved.</p>

    <document-text
      v-if="descriptionShown !== null"
      v-show="descriptionShown"
      class="mt-3"
      :document-id="document.document_id"
      :document-type="document.document_type"
      :shown="descriptionShown"
    />

    <div v-if="searching && !dismissal" class="mt-3 other-access">
      <input-document
        document-type="waypoint"
        waypoint-type="access"
        is-small
        :placeholder="$gettext('Search for an access')"
        :model-value="null"
        @update:model-value="onPicked"
      />
      <p v-if="notAnAccess" class="help is-danger" v-translate>This waypoint is not an access.</p>
    </div>

    <form v-if="dismissing" class="field has-addons mt-3 dismissal-form" @submit.prevent="dismiss">
      <div class="control is-expanded">
        <input
          v-model.trim="reason"
          class="input is-small"
          type="text"
          :maxlength="REASON_MAX_LENGTH"
          :placeholder="$gettext('Why? (optional) By boat, by lift…')"
          :aria-label="$gettext('Reason')"
        />
      </div>
      <div class="control">
        <button
          type="submit"
          class="button is-small is-primary"
          :class="{ 'is-loading': busy === 'dismissal' }"
          :disabled="busy !== null"
          v-translate
        >
          Confirm
        </button>
      </div>
    </form>

    <div v-if="mapShown" class="map mt-3">
      <lazy-map-view :documents="mapDocuments" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, shallowRef, watch } from 'vue';

import DocumentText from './DocumentText.vue';
import { documentRoute, documentTitle } from './deleted-documents';

// imported under another name: the template would resolve <activities> to a prop of the same name
import ActivitiesIcons from '@/components/generics/Activities.vue';
import { LazyMapView } from '@/components/map/lazy-map-view';
import type { ApiData } from '@/js/apis/BaseApi';
import c2c from '@/js/apis/c2c';
import type { DocumentWithoutAccess, SuggestedAccess } from '@/js/apis/c2c/schemas';
import { useGlobalProperties } from '@/js/composables/global-properties';
import constants from '@/js/constants';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

// as the API
const REASON_MAX_LENGTH = 250;

const props = defineProps<{ document: DocumentWithoutAccess }>();
// saving: a change is being saved, until the promise settles; done: it has left the list it was in; undone: it is in it
// again
const emit = defineEmits<{ saving: [saved: Promise<unknown>]; done: []; undone: [] }>();

const { $dateUtils, $documentUtils, $gettext, $ngettext } = useGlobalProperties();
const { letterToDocumentType } = constants;

const uses = computed(() => {
  const n = props.document.uses;
  return props.document.document_type === 'r'
    ? $ngettext('%{n} outing', '%{n} outings', n)
    : $ngettext('%{n} route', '%{n} routes', n);
});

// an access found by its name: no distance
type Access = Omit<SuggestedAccess, 'geometry'> & { geometry: { geom: string } | null };

// the accesses near the tracks of its outings, those of its waypoints and the nearest ones, the others of the API when
// asked
const NEAREST_SHOWN = 3;
const allShown = ref(false);
const suggestions = computed<Access[]>(() => {
  const { suggestions } = props.document;
  const isKnown = (access: Access) => !!access.access_of || !!access.outings;
  const nearest = suggestions.filter((access) => !isKnown(access)).slice(0, NEAREST_SHOWN);
  return suggestions.filter((access) => allShown.value || isKnown(access) || nearest.includes(access));
});

const picked = ref<Access[]>([]);
const accesses = computed<Access[]>(() => {
  const ids = new Set(suggestions.value.map((access) => access.document_id));
  // one found by its name can be one of those not shown yet
  return [...suggestions.value, ...picked.value.filter((access) => !ids.has(access.document_id))];
});
const hiddenCount = computed(() => {
  const ids = new Set(accesses.value.map((access) => access.document_id));
  return props.document.suggestions.filter((access) => !ids.has(access.document_id)).length;
});

// no track of its outings is near an access
const tracksWithoutAccess = computed(() => props.document.outings_without_access ?? []);

/** The day of an outing, or its first and last ones */
function outingDates({ date_start, date_end }: (typeof tracksWithoutAccess.value)[number]) {
  return date_end && date_end !== date_start
    ? $dateUtils.toLocalizedRange(date_start, date_end)
    : $dateUtils.toLocalizedString(date_start, 'll');
}

const linked = reactive(new Set<number>());
// linked by someone else meanwhile: not for this card to undo
const linkedByOthers = reactive(new Set<number>());
const isLinked = (access: Access) => linked.has(access.document_id);

/** Its elevation, distance and public transport */
function describe(access: Access) {
  const details: string[] = [];
  if (access.elevation !== null) {
    details.push(`${access.elevation} m`);
  }
  if (access.distance_km !== null) {
    details.push($gettext('%{km} km', { km: Math.round(access.distance_km * 10) / 10 }));
  }
  if (access.public_transportation_rating) {
    details.push($gettext(access.public_transportation_rating, 'public_transportation_ratings'));
  }
  return details.join(' · ');
}

// the access being saved, or the dismissal: one change at a time
const busy = ref<number | 'dismissal' | null>(null);
const failed = ref(false);

/** Whether the API refused a link, or its removal, because it is done already (its answer was lost, or by someone else) */
function isDoneAlready(error: unknown) {
  const { response } = (error ?? {}) as {
    response?: { status?: number; data?: { errors?: { description?: unknown }[] } };
  };
  const description = response?.status === 400 ? response.data?.errors?.[0]?.description : null;
  return (
    description === 'association (or its back-link) exists already' || description === 'association does not exist'
  );
}

/** Sends the change, then shows it with `apply`, once saved; doneAlready: it was, but not by this request */
function save(what: number | 'dismissal', request: () => ApiData, apply: (doneAlready: boolean) => void) {
  const send = async () => {
    busy.value = what;
    failed.value = false;
    try {
      await request();
      apply(false);
    } catch (error) {
      if (isDoneAlready(error)) {
        apply(true);
      } else {
        failed.value = true;
      }
    } finally {
      busy.value = null;
    }
  };
  emit('saving', send());
}

const accessRef = (access: Access) => ({ document_id: access.document_id, type: 'w' });
const documentRef = () => ({ document_id: props.document.document_id, type: props.document.document_type });

// the document stays, once linked: a traverse has an access at each end
function link(access: Access) {
  save(
    access.document_id,
    () => c2c.association.create(accessRef(access), documentRef()),
    (doneAlready) => {
      dismissing.value = false;
      linked.add(access.document_id);
      if (doneAlready) {
        linkedByOthers.add(access.document_id);
      }
    }
  );
}

function unlink(access: Access) {
  save(
    access.document_id,
    () => c2c.association.remove(accessRef(access), documentRef()),
    () => linked.delete(access.document_id)
  );
}

// another access than the suggested ones
const searching = ref(false);
const notAnAccess = ref(false);

function onPicked(waypoint: C2cDocument | null) {
  if (!waypoint?.document_id) {
    return;
  }
  notAnAccess.value = waypoint.waypoint_type !== 'access';
  if (notAnAccess.value) {
    return;
  }
  searching.value = false;
  const id = waypoint.document_id;
  if (!accesses.value.some((access) => access.document_id === id)) {
    const suggestion = props.document.suggestions.find((access) => access.document_id === id);
    picked.value.push(
      suggestion ?? {
        document_id: id,
        title: $documentUtils.getDocumentTitle(waypoint) || null,
        elevation: waypoint.elevation ?? null,
        public_transportation_rating: waypoint.public_transportation_rating ?? null,
        geometry: waypoint.geometry?.geom ? { geom: waypoint.geometry.geom } : null,
        distance_km: null,
        access_of: null,
      }
    );
  }
}

// no access needed
type Dismissal = Omit<NonNullable<DocumentWithoutAccess['dismissed']>, 'at'> & { at: string | null };

const dismissal = shallowRef<Dismissal | null>(props.document.dismissed);
const dismissing = ref(false);
const reason = ref('');

function dismiss() {
  // the one sent: the input can change meanwhile
  const sent = reason.value;
  save(
    'dismissal',
    () => c2c.moderator.dismissMissingAccess(props.document.document_id, sent),
    () => {
      dismissal.value = { reason: sent || null, by: null, at: null };
      dismissing.value = false;
    }
  );
}

function restore() {
  save(
    'dismissal',
    () => c2c.moderator.restoreMissingAccess(props.document.document_id),
    () => (dismissal.value = null)
  );
}

// the list it was in: those told to need no access, or the others
const wasDismissed = !!props.document.dismissed;
watch(
  () => (wasDismissed ? !dismissal.value : !!dismissal.value || linked.size > 0),
  (hasLeft) => (hasLeft ? emit('done') : emit('undone'))
);

// the description of the route, or the access one of the waypoint, null until asked: loaded once
const descriptionShown = ref<boolean | null>(null);

// the document and the accesses on a map, asked: a map for each document of the list would be too much
const mapShown = ref(false);
const mapDocuments = computed(() => {
  const { document_id, document_type, title, title_prefix, waypoint_type, activities, geometry } = props.document;
  return [
    { document_id, type: document_type, title, title_prefix, waypoint_type, activities, geometry },
    ...accesses.value
      .filter((access) => access.geometry)
      .map((access) => ({ ...access, type: 'w', waypoint_type: 'access' })),
  ] as unknown as C2cDocument[];
});
</script>

<style scoped>
.row-text {
  min-width: 0;
  overflow-wrap: anywhere;
}

.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.5rem 0;
  border-top: 1px solid var(--app-border);
}

/* under the name, not under its icon */
.row-details {
  padding-left: 2em;
}

.to-create {
  padding: 0.75rem 1rem;
  margin-bottom: 0.75rem;
  border-radius: var(--c2c-radius);
  background: var(--app-accent-background);
  color: var(--c2c-text);
}

.outings {
  padding-left: 1.5em;
  list-style: disc outside;
}

/* the same width to link and to undo: the button stays under the pointer */
.row-action {
  flex: none;
  min-width: 6.5rem;
}

.card-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  padding-top: 0.75rem;
  border-top: 1px solid var(--app-border);
}

.card-actions [aria-expanded='true'] {
  border-color: var(--c2c-primary);
}

.map {
  height: 20rem;
}

.other-access {
  max-width: 24rem;
}
</style>
