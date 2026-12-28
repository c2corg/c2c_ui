<template>
  <edition-container v-if="document" :mode="mode" :document="document" :is-loading="saving" @save="save">
    <!-- shown once loaded, as the container is -->
    <template v-if="document">
      <div v-if="draftId" class="notification is-info is-light">
        {{
          $gettext(
            'You are editing a draft saved on this device. Save publishes it; Save without publishing keeps your changes as a draft.'
          )
        }}
      </div>
      <!-- the drafts of the device that this new outing may be: continued rather than written twice -->
      <drafts-proposal v-else-if="mode === 'add'" />
      <form-section
        :title="$gettext('General information')"
        :sub-title="$gettext('Main informations about your outing')"
        expanded-on-load
      >
        <div class="columns">
          <form-field
            class="is-narrow"
            :document="document"
            :field="fields.date_start"
            :max="showBothDates ? document.date_end : currentDate"
            @input="handleDates"
            @click="setCurrentDate"
          />
          <form-field
            class="is-narrow"
            v-show="showBothDates"
            :document="document"
            :field="fields.date_end"
            :min="showBothDates ? document.date_start : undefined"
            :max="currentDate"
            @click="setCurrentDate"
          />
          <div class="column is-narrow">
            <input-checkbox v-model="showBothDates">{{ $gettext('Several days?') }}</input-checkbox>
          </div>
        </div>

        <!-- the trace of the user's watch, while there is none (or it is the picked one, which another can replace) -->
        <outing-trace-picker
          v-if="mode === 'add' && (!document.geometry?.geom_detail || pickedActivityId !== null)"
          :picked-id="pickedActivityId"
          :day="document.date_start"
          @pick="useTrackerActivity"
          @more="openGpsUpload"
        />

        <div class="columns is-multiline">
          <form-field class="is-two-fifths" :document="document" :field="fields.activities" />
          <div class="column">
            <!-- without the possible routes: in an editable map, their markers can be neither hovered nor clicked -->
            <map-input-row
              class="field"
              :document="document"
              geom-detail-editable
              ref="mapInput"
              @move="updateBbox"
              @track="fillFromTrack"
              @elevation="followElevation"
              :initial-extent="initialExtent"
            />
          </div>
        </div>

        <div class="field">
          <label class="label">
            {{ $filters.uppercaseFirstLetter($gettext('routes')) }}:
            <marker-helper name="1063027#routes" />
          </label>
          <div class="control">
            <input class="input" type="text" placeholder="Name" v-model="routeTitle" />
          </div>
        </div>

        <!-- the routes of Favourites saved offline: at hand without a network, or just after coming down from one -->
        <div v-if="offlineRoutes.length" class="field box">
          <label class="label"><fa-icon icon="bookmark" />&nbsp;{{ $gettext('My routes saved offline') }}</label>
          <div v-if="offlineRoutes.length > OFFLINE_PAGE" class="mb-2">
            <input-checkbox v-model="filterOffline">{{ $gettext('Filter by activity, map and name') }}</input-checkbox>
          </div>
          <div v-for="route of matchingOfflineRoutes.slice(0, offlineLimit)" :key="route.document_id">
            <input-checkbox
              :model-value="routeIsAssociated(route.document_id!)"
              @update:model-value="changeRouteAssociation($event, route)"
            >
              <activities :activities="route.activities" class="is-size-4 has-text-secondary" />
              <document-title :document="route" />
            </input-checkbox>
          </div>
          <p v-if="!matchingOfflineRoutes.length">{{ $gettext('No result found') }}</p>
          <button
            v-if="matchingOfflineRoutes.length > offlineLimit"
            type="button"
            class="button is-small mt-2"
            @click="offlineLimit += MORE"
          >
            {{ $gettext('Show more routes') }} ({{ matchingOfflineRoutes.length - offlineLimit }})
          </button>
        </div>

        <div v-if="possibleRoutes.length !== 0" class="field">
          <!-- told apart from the routes saved offline above -->
          <label v-if="offlineRoutes.length" class="label">
            <fa-icon icon="map" />&nbsp;{{ $gettext('Routes on the map') }}
          </label>
          <div v-for="route of possibleRoutes" :key="route.document_id">
            <input-checkbox
              :model-value="routeIsAssociated(route.document_id!)"
              @update:model-value="changeRouteAssociation($event, route)"
            >
              <activities :activities="route.activities" class="is-size-4 has-text-secondary" />
              <document-title :document="route" />,
              <document-rating :document="route" />
            </input-checkbox>
            <document-link :document="route" target="_blank" :title="$gettext('Open in a new tab')">
              <fa-icon icon="link" />
            </document-link>
          </div>
          <button v-if="hiddenRoutes" type="button" class="button is-small mt-2" @click="showMore">
            {{ $gettext('Show more routes') }} ({{ hiddenRoutes }})
          </button>
        </div>

        <div class="notification is-info" v-else>
          <span v-translate>Please move the map, or change the route's name.</span>
          <span v-translate>If the route does not exists in our base, you can create it.</span>
        </div>

        <div class="notification is-info" v-if="showMoreResultsBanner">
          <span v-translate>
            More routes are available. You can move the map, specify the name or set an activity to filter them out.
          </span>
        </div>

        <!-- No route to link (none offline, or not on Camptocamp yet): a note says which one it is, and the outing waits
             as a draft until it is linked from My drafts -->
        <template v-if="mode === 'add' && !document.associations?.routes?.length">
          <p v-if="!showRouteNote" class="help mb-3">
            <a @click="routeNoteOpened = true">{{ $gettext('Route not found? Save without a route') }}</a>
          </p>
          <div v-else class="notification is-warning is-light">
            <p class="has-text-weight-semibold">
              {{ offline.online ? $gettext('Route not found') : $gettext('No route available offline') }}
            </p>
            <p class="mb-2">
              {{ $gettext('Note which route this outing is: you will link it later from My drafts.') }}
            </p>
            <textarea
              v-model="routeNote"
              class="textarea"
              rows="2"
              :placeholder="$gettext('E.g. South face of the Dent du Requin, normal route')"
            />
            <button
              type="button"
              class="button is-warning is-fullwidth mt-2"
              :disabled="saving || !routeNote.trim()"
              @click="saveWithoutRoute"
            >
              {{ $gettext('Save without a route (to complete later)') }}
            </button>
          </div>
        </template>

        <div class="columns is-multiline">
          <form-field :document="document" :field="fields.title" />
          <form-field class="is-narrow" :document="document" :field="fields.partial_trip" />
          <form-field
            class="is-12"
            :document="document"
            :field="fields.route_description"
            :placeholder="$gettext('describe route_conditions')"
          />
        </div>
      </form-section>

      <!-- open on load: the conditions are what the readers of an outing look for, and they count most in its quality -->
      <form-section
        :title="$gettext('Weather & conditions')"
        :sub-title="$gettext('Describe the conditions you encountered during your outing')"
        expanded-on-load
      >
        <div class="columns is-multiline">
          <form-field class="is-6" :document="document" :field="fields.condition_rating" />
          <form-field class="is-6" :document="document" :field="fields.glacier_rating" />
          <form-field class="is-12" :document="document" :field="fields.conditions_levels" />
        </div>
        <div class="columns">
          <form-field :document="document" :field="fields.elevation_up_snow" />
          <form-field :document="document" :field="fields.elevation_down_snow" />
        </div>
        <div class="columns">
          <form-field :document="document" :field="fields.snow_quantity" />
          <form-field :document="document" :field="fields.snow_quality" />
        </div>
        <div class="columns is-multiline">
          <form-field
            class="is-12"
            :document="document"
            :field="fields.conditions"
            :placeholder="$gettext('describe conditions')"
          />
          <form-field
            class="is-6"
            :document="document"
            :field="fields.weather"
            :placeholder="$gettext('describe weather')"
          />
          <form-field
            class="is-6"
            :document="document"
            :field="fields.timing"
            :placeholder="$gettext('describe timing')"
          />
          <form-field class="is-12" :document="document" :field="fields.avalanche_signs" />
          <form-field class="is-12" :document="document" :field="fields.avalanches" />
          <div v-if="seracSuggested || dataAvalancheLinks" class="column is-12 avalanche-suggestions">
            <p class="help is-size-6" v-translate>In addition to your outing report, you can:</p>
            <ul class="help is-size-6">
              <li v-if="seracSuggested">
                <translated-parts
                  :message="
                    $gettext(
                      '%{report} in the %{serac}, where incidents and accidents are shared so that everyone can learn from them.'
                    )
                  "
                >
                  <template #report>
                    <router-link :to="{ name: 'xreport-add', params: { lang: $language.current } }" target="_blank">{{
                      $filters.uppercaseFirstLetter($gettext('add an incident/accident report'))
                    }}</router-link>
                  </template>
                  <template #serac>
                    <router-link :to="{ name: 'serac' }" target="_blank">{{ $gettext('SERAC database') }}</router-link>
                  </template>
                </translated-parts>
              </li>
              <li v-if="dataAvalancheLinks">
                <translated-parts
                  :message="
                    $gettext(
                      '%{report} on %{site}, an association dedicated to improving and sharing knowledge about avalanches.'
                    )
                  "
                >
                  <template #report>
                    <a :href="dataAvalancheLinks.report" target="_blank" rel="noopener noreferrer">{{
                      $gettext('Add an avalanche report')
                    }}</a>
                  </template>
                  <template #site>
                    <a :href="dataAvalancheLinks.home" class="external-link" target="_blank" rel="noopener noreferrer"
                      >data-avalanche.org</a
                    >
                  </template>
                </translated-parts>
              </li>
            </ul>
          </div>
        </div>
      </form-section>

      <form-section
        :title="$gettext('Personal informations')"
        :sub-title="$gettext('People who were with you, and your feelings about this outing')"
      >
        <associations-input-row
          :label="$gettext('participants')"
          :document="document"
          :field="fields.users"
          :load-suggestions="proposePartners ? loadRecentPartners : undefined"
        />
        <div class="columns">
          <form-field :document="document" :field="fields.participant_count" class="is-narrow" />
          <form-field
            :document="document"
            :field="fields.participants"
            :placeholder="$gettext('Without c2c account')"
          />
        </div>
        <div class="columns is-multiline">
          <form-field
            class="is-12"
            :document="document"
            :field="fields.description"
            :label="$gettext('personal comments')"
            :placeholder="$gettext('write your comments')"
          />
          <form-field :document="document" :field="fields.disable_comments" />
        </div>
        <!-- unticked: only the users of the outing see its number of views -->
        <div class="columns">
          <form-field
            :document="document"
            :field="fields.public_view_count"
            :label="$gettext('Show the number of views to everyone')"
          />
        </div>
      </form-section>

      <form-section
        :title="$gettext('Details')"
        :sub-title="$gettext('Detailed figures, like ratings, height differences, frequentation...')"
      >
        <div class="columns">
          <form-field class="is-4" :document="document" :field="fields.frequentation" />
        </div>

        <div class="columns is-multiline">
          <div class="column is-4">
            <form-field no-wrapper :document="document" :field="fields.elevation_access" />
            <form-field no-wrapper :document="document" :field="fields.access_condition" />
            <form-field no-wrapper :document="document" :field="fields.public_transport" />
          </div>
          <form-field class="is-8" :document="document" :field="fields.access_comment" />

          <div class="column is-4">
            <form-field no-wrapper :document="document" :field="fields.lift_status" />
            <form-field no-wrapper :document="document" :field="fields.hut_status" />
          </div>
          <form-field class="is-8" :document="document" :field="fields.hut_comment" />
        </div>

        <div class="columns">
          <form-field class="is-4" :document="document" :field="fields.height_diff_up" />
          <form-field class="is-4" :document="document" :field="fields.height_diff_down" />
          <form-field class="is-4" :document="document" :field="fields.height_diff_difficulties" />
        </div>

        <div class="columns">
          <form-field class="is-4" :document="document" :field="fields.length_total" unit="km" :divisor="1000" />
          <form-field class="is-4" :document="document" :field="fields.elevation_min" />
          <form-field class="is-4" :document="document" :field="fields.elevation_max" />
        </div>

        <div class="columns is-multiline">
          <form-field class="is-4" :document="document" :field="fields.global_rating" />
          <form-field class="is-4" :document="document" :field="fields.rock_free_rating" />
          <form-field class="is-4" :document="document" :field="fields.engagement_rating" />
          <form-field class="is-4" :document="document" :field="fields.equipment_rating" />

          <form-field
            class="is-4"
            :document="document"
            :field="fields.ski_rating"
            prefix="?"
            @click-prefix="showCotometer"
          />
          <form-field class="is-4" :document="document" :field="fields.labande_global_rating" />

          <form-field class="is-4" :document="document" :field="fields.ice_rating" />
          <form-field class="is-4" :document="document" :field="fields.snowshoe_rating" />
          <form-field class="is-4" :document="document" :field="fields.via_ferrata_rating" />
          <form-field class="is-4" :document="document" :field="fields.hiking_rating" />
        </div>

        <div class="columns">
          <form-field class="is-4" :document="document" :field="fields.mtb_down_rating" />
          <form-field class="is-4" :document="document" :field="fields.mtb_up_rating" />
        </div>

        <div class="columns">
          <quality-field ref="quality" class="is-4" :document="document" />
        </div>
      </form-section>

      <!-- TODO where is that ??
              <form-field :document="document" :field="fields.summary"/>
          -->
      <cotometer-window ref="cotometer" v-if="document" v-model="document.ski_rating" />

      <div v-if="mode === 'add'" class="keep-on-phone">
        <button
          type="button"
          class="button is-fullwidth"
          :class="{ 'is-loading': saving }"
          @click="saveWithoutPublishing"
        >
          {{ $gettext('Save without publishing') }}
        </button>
        <p class="help">
          {{ $gettext('A draft on this device, complete or not: finish and publish it later from My drafts.') }}
        </p>
      </div>
    </template>
  </edition-container>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue';
import { useRoute } from 'vue-router';

import AssociationsInputRow from './utils/AssociationsInputRow.vue';
import CotometerWindow from './utils/CotometerWindow.vue';
import DraftsProposal from './utils/DraftsProposal.vue';
import EditionContainer from './utils/EditionContainer.vue';
import FormField from './utils/FormField.vue';
import FormSection from './utils/FormSection.vue';
import MapInputRow from './utils/MapInputRow.vue';
import QualityField from './utils/QualityField.vue';
import { useDocumentEdition } from './utils/document-edition';
import { forgetTrackSetAside, takeTrackSetAside, trackFromHash } from './utils/prefill-from-query';
import { MORE, isInBbox, normalize, routeFilter, useRouteProposals } from './utils/route-proposals';

import OutingTracePicker from '@/components/tracking/OutingTracePicker.vue';
import c2c from '@/js/apis/c2c';
import type { Activity, Geometry } from '@/js/apis/tracking-service';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { CONFIDENT_FIT } from '@/js/geo/locate-images';
import { hasTimedTrack, locateOutingImages } from '@/js/locate-outing-images';
import {
  OutingFill,
  ROUTE_FIELDS,
  ROUTE_HEIGHTS,
  ROUTE_RATINGS,
  routeFacts,
  trackFacts,
  type TrackTimes,
} from '@/js/outing-fill';
import { trackTimeZone } from '@/js/time-zone';
import { notify, toast } from '@/js/toast';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';
import { OFFLINE_MODE } from '@/pwa/offline-store';
import { useOfflineStore } from '@/stores/offline';

const { $documentUtils, $dateUtils, $user, $gettext, $ngettext, $language } = useGlobalProperties();
const pageRoute = useRoute();

const {
  fields,
  saving,
  mode,
  document,
  save,
  draftId,
  routeAddedToDraft,
  givenInUrl,
  keepOnPhone,
  saveWithoutPublishing,
} = useDocumentEdition({
  afterLoad,
  afterRestore,
  beforeSave,
  afterSaved,
});
const offline = useOfflineStore();

const mapInput = useTemplateRef<InstanceType<typeof MapInputRow>>('mapInput');
const quality = useTemplateRef<{ beforeSave(): void }>('quality');
const cotometer = useTemplateRef<{ show(): void }>('cotometer');

const showBothDates = ref(false);
const currentDate = ref(getCurrentDateString());
// an avalanche triggered by someone of the outing: its story is welcome in SERAC, the incidents and accidents database
const seracSuggested = computed(() => !!document.value?.avalanche_signs?.includes('accidental_avalanche'));
const dataAvalancheLinks = computed(() => {
  if (
    !document.value?.avalanche_signs?.some((sign) => sign === 'natural_avalanche' || sign === 'accidental_avalanche')
  ) {
    return null;
  }

  const lang = ['fr', 'en', 'es', 'it'].includes($language.current ?? '') ? $language.current : 'en';
  return {
    report: `https://www.data-avalanche.org/ReportAnAvalanche?lang=${lang}`,
    home: `https://www.data-avalanche.org/?lang=${lang}`,
  };
});

// the routes saved offline in Favourites. Not once the outing has a track, while online: the routes it followed are
// proposed then, and those of Favourites are noise above them
const offlineRoutes = computed(() =>
  document.value?.geometry?.geom_detail && offline.online
    ? []
    : offline.savedDocs
        .filter((entry) => entry.type === 'route' && entry.mode === OFFLINE_MODE && entry.data)
        .map((entry) => entry.data as C2cDocument)
);

// an outing whose route cannot be linked: a note, and it waits as a draft. Offered at once without a network
const routeNote = ref('');
const routeNoteOpened = ref(false);
const showRouteNote = computed(() => !offline.online || routeNoteOpened.value);

function saveWithoutRoute() {
  const doc = document.value!;
  if (!doc.activities?.length || !doc.date_start) {
    toast({
      message: $gettext('Choose the activity and the date before saving.'),
      type: 'is-warning',
      position: 'center',
    });
    return;
  }
  handleDates();
  void keepOnPhone(
    $gettext('Draft saved on this device. Link its route from My drafts to publish it.'),
    'is-success',
    routeNote.value
  );
}

// the fields filled for the user (src/js/outing-fill.ts): by the links that opened the form, the routes, the track
let fill: OutingFill | null = null;

// the tracker activity whose trace is in the form, as long as it is
const trackerPick = ref<{ id: number; geom?: string | null } | null>(null);
const pickedActivityId = computed(() => {
  const geom = document.value?.geometry?.geom_detail;
  return geom && trackerPick.value?.geom === geom ? trackerPick.value.id : null;
});

// the trace picker: the track of a tracker activity
function useTrackerActivity({ activity, geometry }: { activity: Activity; geometry: Geometry }) {
  mapInput.value!.setGeometry({ geojson: geometry, activity });
}

// an older tracker activity, or a GPS file: the window of the map
function openGpsUpload() {
  mapInput.value!.openGPSModal();
}

// the days follow the dates filled or given back
function followDays(fields: string[]) {
  if (fields.includes('date_start') || fields.includes('date_end')) {
    const doc = document.value!;
    showBothDates.value = !!doc.date_end && doc.date_start !== doc.date_end;
  }
}

// a whole new track (a GPS file, a tracker activity, through the map or the trace picker): what the previous one
// filled goes back, then it fills the days, figures and activities the user did not enter
async function fillFromTrack({ activity, ...times }: TrackTimes & { activity: Activity | null }) {
  const doc = document.value!;
  const geomDetail = doc.geometry?.geom_detail;
  // each track read, even one with the same points as the previous one (another tracker activity)
  const read = ++tracksRead;
  // the corrections of the track before this one do not matter
  elevationChanges.clear();
  // the days of the place of the track: an early start in Nepal is the day before in France
  const timeZone = await trackTimeZone(geomDetail);
  const current = doc.geometry?.geom_detail;
  // the same track with its elevations corrected meanwhile still fills the outing
  const corrected = !!geomDetail && correctedTo(geomDetail) === current;
  if (document.value !== doc || read !== tracksRead || (current !== geomDetail && !corrected)) {
    // another track came meanwhile: it fills the outing
    return;
  }
  fill ??= new OutingFill(doc);
  const givenBack = fill.giveBack('track');
  const facts = trackFacts(geomDetail, times, activity, timeZone);
  followDays([...givenBack, ...fill.write('track', facts)]);
  trackerPick.value = activity ? { id: activity.id, geom: doc.geometry?.geom_detail } : null;
}

// the tracks read so far: only the last one fills the outing
let tracksRead = 0;

// the corrections of the elevations of the track: the same track, each geom_detail to the next one
const elevationChanges = new Map<string, string>();

// the geom_detail of a track after the corrections of its elevations, if any
function correctedTo(geomDetail: string) {
  const seen = new Set([geomDetail]);
  let current = geomDetail;
  for (
    let next = elevationChanges.get(current);
    next !== undefined && !seen.has(next);
    next = elevationChanges.get(current)
  ) {
    seen.add(next);
    current = next;
  }
  return current;
}

// the elevations of the track corrected: still the track of the tracker activity it came from
function followElevation({ from, to }: { from: string; to: string }) {
  elevationChanges.set(from, to);
  if (trackerPick.value?.geom === from) {
    trackerPick.value = { ...trackerPick.value, geom: to };
  }
}

// the activities the routes last filled for: the figures of others are hidden, but would be stored and found by the
// searches (a tracker activity recorded as a hike on a ski touring route, an activity changed by the user)
let routesFilledFor: string | null = null;
const activitiesKey = (doc: C2cDocument | undefined) => (doc?.activities ?? []).join(',');

// the fields the linked routes fill, recomputed from all of them on each link or unlink: what they filled before goes
// back first (see routeFacts()). On a change of the activities, the routes do not fill them again: the user who
// unchecked the last one is choosing another, and meanwhile no figure (routeFacts() would take those of the activity
// of the routes, hidden without any activity)
function fillFromRoutes({ activities = true } = {}) {
  const doc = document.value!;
  fill ??= new OutingFill(doc);
  fill.giveBack('route');
  // the activities not filled by the routes (entered, given in the url, by the track) choose the figures they fill
  const facts = routeFacts(
    routes(),
    (route) => $documentUtils.getDocumentTitle(route, doc.locales?.[0]?.lang),
    doc.activities
  );
  if (!activities) {
    delete facts.activities;
    if (!doc.activities?.length) {
      [...ROUTE_HEIGHTS, ...ROUTE_RATINGS].forEach((field) => delete facts[field]);
    }
  }
  fill.write('route', facts);
  routesFilledFor = activitiesKey(doc);
}

const routes = () => document.value!.associations!.routes!;

// the routes proposed to associate (see route-proposals.ts)
const {
  text: routeTitle,
  bbox,
  routes: possibleRoutes,
  hidden: hiddenRoutes,
  moreResults: showMoreResultsBanner,
  showMore,
  moveMap,
  suggest,
} = useRouteProposals({
  associated: () => document.value?.associations?.routes ?? [],
  activities: () => document.value?.activities ?? [],
  title: (route) => $documentUtils.getDocumentTitle(route),
});

// the routes saved offline listed before "show more"
const OFFLINE_PAGE = 5;
const offlineLimit = ref(OFFLINE_PAGE);
// on demand, only those that fit the activities of the outing, the map and the name typed
const filterOffline = ref(false);
const matchingOfflineRoutes = computed(() => {
  // without its checkbox (few routes), the filter does not apply
  if (!filterOffline.value || offlineRoutes.value.length <= OFFLINE_PAGE) {
    return offlineRoutes.value;
  }
  const matches = routeFilter(document.value?.activities ?? [], routeTitle.value, (route) =>
    $documentUtils.getDocumentTitle(route)
  );
  return offlineRoutes.value.filter((route) => matches(route) && (!bbox.value || isInBbox(route, bbox.value)));
});

// the list starts short again when the filter is toggled, or what it filters on changes
watch(
  () => filterOffline.value && JSON.stringify([normalize(routeTitle.value), document.value?.activities, bbox.value]),
  () => (offlineLimit.value = OFFLINE_PAGE)
);

const initialExtent = computed(() => {
  if (pageRoute.query.initial_bbox) {
    return String(pageRoute.query.initial_bbox).split(',').map(parseFloat);
  } else if (routes().length) {
    return $documentUtils.getDocumentsBbox(routes());
  }

  return null;
});

// the users of the recent outings of the user, proposed first when adding participants, to a participant of the
// outing only: a moderator editing the outing of others would get their own partners
const proposePartners = ref(false);

async function loadRecentPartners(): Promise<C2cDocument[]> {
  const response = await c2c.userProfile.partners.get();
  return response.data.partners;
}

// the track when the form opened: a track added or replaced locates the images of the outing (#4259)
let loadedTrack: string | null | undefined;

function afterLoad() {
  const doc = document.value!;
  // the fields given in the url (?date_start=, ?title=…) count as entered: neither the routes nor a track replace them
  const given = [...givenInUrl.value];
  // a day given in the url alone (?date_start=): the outing lasts that day
  if (mode.value === 'add' && !draftId.value && doc.date_start && !doc.date_end) {
    doc.date_end = doc.date_start;
    if (given.includes('date_start')) {
      given.push('date_end');
    }
  }
  fill = new OutingFill(doc);
  // the activities as loaded (a draft): the figures the routes filled for them stay, until the activities change
  routesFilledFor = activitiesKey(doc);
  // a new outing: what the links that opened the form gave was filled, not entered. The routes they link, in their
  // order (not the one of the answers), fill it as any linked route
  if (mode.value === 'add' && !draftId.value) {
    const linked = String(pageRoute.query.r ?? '').split(',');
    routes().sort((a, b) => linked.indexOf(String(a.document_id)) - linked.indexOf(String(b.document_id)));
    fill.clear(ROUTE_FIELDS.filter((field) => field !== 'activities' && !given.includes(field)));
    const filled = Object.keys(fill.snapshot()).filter((field) => !given.includes(field));
    fill.record('prefill', Object.fromEntries(filled.map((field) => [field, null])));
    fillFromRoutes();
  } else if (draftId.value && routeAddedToDraft.value) {
    // a draft continued from a route's page: that route fills the fields still empty, as a route linked
    fillFromRoutes();
  }
  loadedTrack = doc.geometry?.geom_detail;
  showBothDates.value = doc.date_start !== doc.date_end;
  // on creation, the user is already a participant
  proposePartners.value = (doc.associations?.users ?? []).some((user) => user.document_id === $user.id);
  // the fragment still percent-encoded, not route.hash: see trackFromHash(). Or the track set aside while signing in
  let track: string | null = null;
  if (mode.value === 'add') {
    track = trackFromHash(window.location.hash);
    if (track === null) {
      track = takeTrackSetAside(window.location.hash);
    } else {
      // the url gives its own track: one set aside for another form is forgotten
      forgetTrackSetAside();
    }
  }
  if (track !== null) {
    void setGeometryFromUrl(track);
  }
}

// the track given in the url (#geom=): what a GPS file holds, as its text (GeoJSON in degrees, GPX, KML), read as
// that file would be. With times, it gives the date when the url did not
async function setGeometryFromUrl(geom: string) {
  // the map is drawn with the document, after this hook
  await nextTick();
  mapInput.value?.setGeometry({ text: geom });
}

function updateBbox(newBbox: number[]) {
  if (bbox.value === null && initialExtent.value === null && mode.value === 'add') {
    // IF it's the very first load
    // AND if there is no specific bbox expected in th URL
    // AND you are creating an outing
    // THEN the bbox will be the default one => do not load possible routes
    bbox.value = newBbox;
    return;
  }

  // the first box is where the editor placed the map, not a move of the user
  moveMap(newBbox, bbox.value !== null);
}

// placed by the editor: the search follows the new box
async function fitMapToDocuments() {
  moveMap((await mapInput.value!.fitMapToDocuments()) as number[], false);
}

function changeRouteAssociation(addRoute: boolean, route: C2cDocument) {
  // Adding a route still present, or removing a route not present?
  if ((!addRoute && !routeIsAssociated(route.document_id!)) || (addRoute && routeIsAssociated(route.document_id!))) {
    return;
  }

  const doc = document.value!;

  if (addRoute) {
    routes().push(route);

    if (routes().length === 1) {
      nextTick(async () => {
        // for first association, force the localization to be the route localization
        fillFromRoutes();
        // the search follows the map
        await fitMapToDocuments();
      });
    } else {
      fillFromRoutes();
    }
  } else {
    doc.associations!.routes = routes().filter((r) => r.document_id !== route.document_id);
    // the location, title... of the route go, those of the routes left come
    fillFromRoutes();
  }
}

function routeIsAssociated(routeId: number) {
  return routes().filter((route) => route.document_id === routeId).length !== 0;
}

function handleDates() {
  const doc = document.value!;
  if (!showBothDates.value) {
    doc.date_end = doc.date_start;
  } else if (doc.date_end! < doc.date_start!) {
    doc.date_end = doc.date_start;
  }
}

function setCurrentDate() {
  currentDate.value = getCurrentDateString();
}

// the copy of an edition left unsaved put back: its values count as entered (what filled the form as loaded may have
// filled the same values: given back, they would be lost), and its activities are those its figures were filled for
function afterRestore() {
  const doc = document.value;
  if (!doc) {
    return;
  }
  fill = new OutingFill(doc);
  routesFilledFor = activitiesKey(doc);
}

function beforeSave() {
  handleDates();
  quality.value!.beforeSave();
}

// the images without a location of their own, on the new track: only when the times of their camera fit it
async function afterSaved(doc: C2cDocument) {
  if (doc.geometry?.geom_detail === loadedTrack || !doc.associations?.images?.length || !hasTimedTrack(doc)) {
    return;
  }
  const located = await locateOutingImages(
    doc,
    doc.locales![0]!.lang,
    $user,
    $gettext('Location computed from the GPS track of the outing'),
    { minFit: CONFIDENT_FIT }
  );
  if (located.length) {
    notify(
      $ngettext(
        '%{n} image located on the GPS track of the outing',
        '%{n} images located on the GPS track of the outing',
        located.length
      ),
      'is-success'
    );
  }
}

function showCotometer() {
  cotometer.value!.show();
}

function getCurrentDateString() {
  return $dateUtils.toLocalizedString(new Date(), 'YYYY-MM-DD');
}

watch(showBothDates, handleDates);

// the activities of a new outing changed (by the user, a track): the routes fill the figures of the new ones
watch(
  () => activitiesKey(document.value),
  (key) => {
    if (mode.value === 'add' && fill && key !== routesFilledFor && document.value?.associations?.routes?.length) {
      fillFromRoutes({ activities: false });
    }
  }
);

// the track removed: what it filled goes back where not edited since, and the linked routes fill what is empty again
function giveBackTrack() {
  const doc = document.value;
  if (!fill || !doc) {
    return;
  }
  followDays(fill.giveBack('track'));
  fillFromRoutes();
  trackerPick.value = null;
}

// the routes the track followed: for the track of the loaded outing, a track added, changed or removed
watch(
  () => document.value?.geometry?.geom_detail,
  (to, from) => {
    if (to === from) {
      return;
    }
    // removed: the document loaded without a track (undefined, then null) had none to give back
    if (!to && from) {
      giveBackTrack();
    }
    suggest(to);
    if (from === null && to) {
      // a track added: the map shows it
      nextTick(fitMapToDocuments);
    }
  }
);
</script>

<style scoped>
.keep-on-phone {
  margin: 1.5rem 0 0.5rem;
}

.avalanche-suggestions li {
  margin-left: 1.25em;
  list-style: disc outside;
}
</style>
