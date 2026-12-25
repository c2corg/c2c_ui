<template>
  <!-- what the map of /map shows: the tracks of the GPS files dropped on it (kept in this browser), the routes and
       outings drawn by the overlays, the waypoints of the view. On the right of the map, under it on a phone -->
  <aside
    class="map-tracks-panel"
    :class="{ 'is-collapsed': collapsed, 'is-side': side }"
    :aria-label="$gettext('On the map')"
  >
    <header class="panel-header">
      <button type="button" class="panel-toggle" :aria-expanded="!collapsed" @click="collapsed = !collapsed">
        <fa-icon :icon="toggleIcon" fixed-width />
        <strong>{{ $gettext('On the map') }}</strong>
        <!-- folded, on the side: what the panel holds, since the lists are out of sight -->
        <span v-if="collapsed && !bottom" class="panel-counts">{{ counts }}</span>
      </button>
      <button
        type="button"
        class="button is-small panel-draw"
        :class="{ 'is-primary': drawing }"
        :aria-pressed="drawing"
        :title="$gettext('Draw a new track on the map')"
        @click="$emit('draw-track')"
      >
        <fa-icon icon="pen" />
        <span>{{ $gettext('Draw') }}</span>
      </button>
      <label class="button is-small is-primary panel-import" :title="importTitle">
        <input type="file" multiple :accept="accept" class="panel-import-input" @change="onFileInput" />
        <fa-icon icon="upload" />
        <span>{{ $gettext('Import a track') }}</span>
      </label>
    </header>

    <div v-show="!collapsed" ref="body" class="panel-body">
      <!-- the GPS files: file, then its tracks -->
      <map-panel-section :foldable="side" :folded="isFolded('files')" @toggle="toggleFold('files')">
        <template #title>
          {{ $gettext('My tracks') }}
          <span v-if="trackCount" class="panel-meta">({{ trackCount }})</span>
        </template>
        <p v-if="gpsFiles.loadFailed" class="panel-hint">
          {{ $gettext('The tracks kept in this browser could not be read') }}
        </p>
        <p v-if="gpsFiles.saveFailed" class="panel-hint">
          {{ $gettext('A change of the tracks could not be kept in this browser') }}
        </p>
        <p v-if="!files.length" class="panel-hint">{{ importTitle }}</p>
        <ul class="panel-tree">
          <li v-for="file of files" :key="file.id">
            <div class="panel-row panel-file">
              <button
                type="button"
                class="panel-icon-button"
                :aria-label="collapsedFiles.has(file.id) ? $gettext('Expand') : $gettext('Collapse')"
                @click="toggleFile(file.id)"
              >
                <fa-icon :icon="collapsedFiles.has(file.id) ? 'chevron-right' : 'chevron-down'" fixed-width />
              </button>
              <input
                type="checkbox"
                :checked="file.visible"
                :aria-label="$gettext('Visible on the map')"
                @change="gpsFiles.update(file, () => (file.visible = !file.visible))"
              />
              <span class="panel-name" :title="file.name">{{ file.name }}</span>
              <button type="button" class="panel-icon-button" :title="$gettext('Zoom to')" @click="fitFile(file)">
                <fa-icon icon="search" />
              </button>
              <button
                type="button"
                class="panel-icon-button"
                :title="$gettext('Download GPX')"
                @click="exportFile(file)"
              >
                <fa-icon icon="download" />
              </button>
              <button type="button" class="panel-icon-button" :title="$gettext('Delete')" @click="removeFile(file)">
                <fa-icon icon="trash" />
              </button>
            </div>
            <ul v-if="!collapsedFiles.has(file.id)" class="panel-tree">
              <li
                v-for="track of file.tracks"
                :key="track.id"
                :ref="(element) => setItemElement(`track:${track.id}`, element)"
                class="panel-row panel-track"
                :class="{
                  'is-highlighted': track.id === highlightedUserTrack,
                  'is-selected': selected.includes(track.id),
                  'is-hidden': !file.visible || !track.visible,
                }"
                @mouseenter="$emit('highlight-user-track', track.id)"
                @mouseleave="$emit('highlight-user-track', null)"
                @click="selectTrack(track.id, $event)"
              >
                <input
                  type="checkbox"
                  :checked="track.visible"
                  :aria-label="$gettext('Visible on the map')"
                  @click.stop
                  @change="gpsFiles.update(file, () => (track.visible = !track.visible))"
                />
                <input
                  type="color"
                  class="panel-color"
                  :value="track.color"
                  :aria-label="$gettext('Colour')"
                  @click.stop
                  @change="gpsFiles.update(file, () => (track.color = ($event.target as HTMLInputElement).value))"
                />
                <!-- a button, for the keyboard: Enter selects the track, Space adds it to the selection (or takes it
                     off) -->
                <button
                  type="button"
                  class="panel-name panel-name-button"
                  :title="track.name"
                  :aria-pressed="selected.includes(track.id)"
                  @click.stop="selectTrack(track.id, $event)"
                  @keydown.enter.prevent="selectTrack(track.id, $event)"
                  @keydown.space.prevent="toggleTrack(track.id)"
                >
                  {{ track.name }}
                  <span class="panel-meta">{{ figuresText(track) }}</span>
                </button>
                <button
                  type="button"
                  class="panel-icon-button"
                  :title="$gettext('Zoom to')"
                  @click.stop="$emit('fit', lonLatExtent([track]))"
                >
                  <fa-icon icon="search" />
                </button>
                <button
                  type="button"
                  class="panel-icon-button"
                  :class="{ 'is-active': track.id === editedTrack }"
                  :aria-pressed="track.id === editedTrack"
                  :title="$gettext('Edit on the map')"
                  @click.stop="$emit('edit-track', track.id === editedTrack ? null : track.id)"
                >
                  <fa-icon icon="pen" />
                </button>
                <button
                  type="button"
                  class="panel-icon-button"
                  :title="$gettext('Delete')"
                  @click.stop="removeTrack(track.id)"
                >
                  <fa-icon icon="trash" />
                </button>
              </li>
              <li v-if="file.waypoints.length" class="panel-row panel-meta">
                <fa-icon icon="map-marker-alt" fixed-width />
                {{ $gettext('Waypoints') }}: {{ file.waypoints.length }}
              </li>
            </ul>
          </li>
        </ul>
        <div v-if="selectedTracks.length > 1" class="panel-merge">
          <button type="button" class="button is-small" @click="mergeSelected">
            <fa-icon icon="object-group" />
            <span>{{ $gettext('Merge the selected tracks') }} ({{ selectedTracks.length }})</span>
          </button>
        </div>
        <p v-else-if="trackCount > 1" class="panel-hint">
          {{
            $gettext('Ctrl-click or Shift-click the tracks (or press Space on them) to select several, and merge them')
          }}
        </p>
      </map-panel-section>

      <!-- the track selected: its figures, its profile, what can be done with it -->
      <map-panel-section
        v-if="selectedTrack"
        class="panel-selected"
        :foldable="side"
        :folded="isFolded('selected')"
        @toggle="toggleFold('selected')"
      >
        <template #title>
          <span class="panel-swatch" :style="{ background: selectedTrack.color }" />
          {{ selectedTrack.name }}
        </template>
        <dl class="panel-figures">
          <div>
            <dt>{{ $gettext('Distance') }}</dt>
            <dd>{{ formatDistance(selectedFigures!.distance * 1000, $language.current) }}</dd>
          </div>
          <div>
            <dt>{{ $gettext('height_diff_up') }}</dt>
            <dd>{{ Math.round(selectedFigures!.heightDiffUp) }} m</dd>
          </div>
          <div>
            <dt>{{ $gettext('height_diff_down') }}</dt>
            <dd>{{ Math.round(selectedFigures!.heightDiffDown) }} m</dd>
          </div>
          <div v-if="selectedFigures!.totalTime">
            <dt>{{ $gettext('Duration') }}</dt>
            <dd>{{ formatDuration(selectedFigures!.totalTime) }}</dd>
          </div>
        </dl>
        <elevation-profile :key="selectedTrack.id" :document="profileDocument!" class="panel-profile" />
        <div class="buttons panel-actions">
          <a class="button is-small is-primary" :href="outingHref" @click.prevent="createOuting">
            <fa-icon icon="plus" />
            <span>{{ $gettext('Create an outing with this track') }}</span>
          </a>
          <button type="button" class="button is-small" @click="exportTracks([selectedTrack], selectedTrack.name)">
            <fa-icon icon="download" />
            <span>{{ $gettext('Download GPX') }}</span>
          </button>
        </div>
      </map-panel-section>

      <!-- what the two lists below, and the map, show: what is in the view, or what is along the track selected -->
      <div v-if="selectedTrack" class="panel-scope" role="group" :aria-label="$gettext('Show on the map')">
        <button type="button" :aria-pressed="!along" @click="$emit('update:along', false)">
          {{ $gettext('The whole map') }}
        </button>
        <button type="button" :aria-pressed="along" @click="$emit('update:along', true)">
          {{ $gettext('Along my track') }}
        </button>
      </div>

      <!-- the routes and outings the overlays draw -->
      <map-panel-section
        class="is-list"
        :class="{ 'is-maximized': maximized === 'tracks' }"
        :foldable="side"
        :folded="isFolded('tracks')"
        @toggle="toggleFold('tracks')"
      >
        <template #title>
          {{ $gettext('Routes and outings') }}
          <span v-if="overlayTracks.length" class="panel-meta">({{ overlayTracks.length }})</span>
        </template>
        <p v-if="!overlayTracks.length" class="panel-hint">
          {{
            near
              ? $gettext('Turn on the Routes or Outings layer to list those that go along your track')
              : $gettext('Turn on the Routes or Outings layer and zoom in to list their tracks')
          }}
        </p>
        <ul class="panel-list">
          <li
            v-for="track of shownOverlayTracks"
            :key="`${track.type}-${track.document_id}`"
            :ref="(element) => setItemElement(`${track.type}:${track.document_id}`, element)"
            class="panel-row"
            :class="{ 'is-highlighted': isHighlighted(track) }"
            @mouseenter="$emit('highlight-document', track)"
            @mouseleave="$emit('highlight-document', null)"
          >
            <span class="panel-swatch" :class="track.type === 'o' ? 'is-outing' : 'is-route'" />
            <span class="panel-name">
              <router-link
                :to="{ name: $documentUtils.getDocumentType(track.type), params: { id: track.document_id } }"
                @click.capture="openRow($event, track)"
                >{{ track.title }}</router-link
              >
              <span v-if="track.date_end" class="panel-meta">
                {{ $dateUtils.toLocalizedString(track.date_end, 'll') }}</span
              >
            </span>
            <span v-if="near" class="panel-meta panel-along">
              {{ $gettext('%{distance} in common', { distance: sharedText(track) }) }}
            </span>
          </li>
        </ul>
        <template v-if="overlayTracks.length > ROWS" #footer>
          <div v-if="overlayTracks.length > ROWS" class="panel-more">
            <button type="button" @click="toggleExpanded('tracks')">
              {{
                expanded.tracks ? $gettext('Show fewer') : $gettext('%{n} more…', { n: overlayTracks.length - ROWS })
              }}
              <fa-icon v-if="side" :icon="expanded.tracks ? 'compress' : 'expand'" />
            </button>
          </div>
        </template>
      </map-panel-section>

      <!-- the waypoints of the view, unless the "Waypoints" button of the map hides them -->
      <map-panel-section
        v-if="showWaypoints"
        class="is-list"
        :class="{ 'is-maximized': maximized === 'waypoints' }"
        :foldable="side"
        :folded="isFolded('waypoints')"
        @toggle="toggleFold('waypoints')"
      >
        <template #title>
          {{ $gettext('Waypoints') }}
          <span v-if="waypoints.length" class="panel-meta">({{ waypoints.length }})</span>
        </template>
        <label v-if="near" class="panel-hint panel-reach">
          {{ $gettext('Distance to the track, at most') }}
          <select :value="reach" @change="$emit('update:reach', Number(($event.target as HTMLSelectElement).value))">
            <option v-for="distance of REACHES" :key="distance" :value="distance">
              {{ formatDistance(distance, $language.current) }}
            </option>
          </select>
        </label>
        <p v-if="!waypoints.length && !waypointsMissing" class="panel-hint">
          {{ near ? $gettext('No waypoint this close to the track') : $gettext('Zoom in to see the waypoints') }}
        </p>
        <ul class="panel-list">
          <li
            v-for="waypoint of listedWaypoints"
            :key="waypoint.document_id"
            :ref="(element) => setItemElement(`w:${waypoint.document_id}`, element)"
            class="panel-row"
            :class="{ 'is-highlighted': isHighlighted(waypoint) }"
            @mouseenter="$emit('highlight-document', waypoint)"
            @mouseleave="$emit('highlight-document', null)"
          >
            <icon-waypoint-type :waypoint-type="waypoint.waypoint_type" fixed-width />
            <span class="panel-name">
              <router-link
                :to="{ name: 'waypoint', params: { id: waypoint.document_id } }"
                @click.capture="openRow($event, waypoint)"
              >
                <document-title :document="waypoint" />
              </router-link>
              <span v-if="waypoint.elevation" class="panel-meta">{{ waypoint.elevation }} m</span>
            </span>
            <span v-if="near" class="panel-meta panel-along">{{ alongText(waypoint) }}</span>
          </li>
        </ul>
        <template v-if="shownWaypoints.length > ROWS" #footer>
          <div v-if="shownWaypoints.length > ROWS" class="panel-more">
            <button type="button" @click="toggleExpanded('waypoints')">
              {{
                expanded.waypoints
                  ? $gettext('Show fewer')
                  : $gettext('%{n} more…', { n: shownWaypoints.length - ROWS })
              }}
              <fa-icon v-if="side" :icon="expanded.waypoints ? 'compress' : 'expand'" />
            </button>
          </div>
        </template>
        <p v-if="waypointsMissing || waypoints.length > shownWaypoints.length" class="panel-hint">
          {{
            near
              ? $gettext('Choose a shorter distance to see all the waypoints')
              : $gettext('Zoom in to see all the waypoints')
          }}
        </p>
      </map-panel-section>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { computed, type ComponentPublicInstance, onMounted, type PropType, reactive, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import MapPanelSection from '@/components/map/MapPanelSection.vue';
import type { DensityTrack } from '@/components/map/density-overlays';
import { type NearTrack, REACHES, waypointPosition } from '@/components/map/near-track';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { GPX_MIME } from '@/js/geo/formats/gpx';
import { lineCoordinates } from '@/js/geo/geometry';
import {
  type GpsFile,
  type GpsTrack,
  lonLatExtent,
  outingTrackText,
  trackFigures,
  trackGeometry3857,
  tracksToGpx,
} from '@/js/geo/gps-file';
import { gpsFileAccept, loadGpsFile } from '@/js/geo/gps-file-input';
import { formatDistance, formatNumber } from '@/js/length-format';
import { opensInNewTab } from '@/js/new-tab';
import { toast } from '@/js/toast';
import utils from '@/js/utils';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';
import { useGpsFilesStore } from '@/stores/gps-files';
import ElevationProfile from '@/views/document/utils/boxes/ElevationProfile.vue';

// the GPS files of the import button (iOS: any file)
const accept = gpsFileAccept();
// the waypoints listed at most: the map shows up to 500
const MAX_WAYPOINTS = 200;
// the rows of a list shown, the others behind its "N more…" line: a list does not push the others out of the panel
const ROWS = 8;

type Highlightable = { type?: string; document_id?: number };

const props = defineProps({
  waypoints: { type: Array as PropType<C2cDocument[]>, default: () => [] },
  // along a track: the API has more of them than what it gave
  waypointsMissing: { type: Boolean, default: false },
  // false: the waypoints are hidden on the map, their section too
  showWaypoints: { type: Boolean, default: true },
  overlayTracks: { type: Array as PropType<DensityTrack[]>, default: () => [] },
  highlightedDocument: { type: Object as PropType<Highlightable | null>, default: null },
  highlightedUserTrack: { type: String as PropType<string | null>, default: null },
  // the ids of the tracks selected: the last one is shown with its profile
  selected: { type: Array as PropType<string[]>, default: () => [] },
  // under the map (a phone): the panel opens and closes up and down
  bottom: { type: Boolean, default: false },
  // the track edited on the map, and whether a new one is drawn
  editedTrack: { type: String as PropType<string | null>, default: null },
  drawing: { type: Boolean, default: false },
  // the lists keep to what is along the track selected: its index then, and how far from it the waypoints are
  along: { type: Boolean, default: false },
  near: { type: Object as PropType<NearTrack | null>, default: null },
  reach: { type: Number, default: 0 },
});

const emit = defineEmits<{
  'highlight-document': [document: Highlightable | null];
  'highlight-user-track': [id: string | null];
  fit: [extent: number[] | null];
  'update:selected': [ids: string[]];
  'update:along': [along: boolean];
  'update:reach': [metres: number];
  // a track to edit on the map, or none
  'edit-track': [id: string | null];
  // a new track to draw on the map
  'draw-track': [];
  // a route, an outing or a waypoint of the lists: its sheet on the map
  'open-document': [document: C2cDocument | DensityTrack];
}>();

const { $gettext, $ngettext, $language } = useGlobalProperties();
const router = useRouter();
const gpsFiles = useGpsFilesStore();

const collapsed = ref(false);
const collapsedFiles = ref(new Set<string>());
const body = ref<HTMLElement>();

const files = computed(() => gpsFiles.files);
const allTracks = computed(() => files.value.flatMap((file) => file.tracks));
const trackCount = computed(() => allTracks.value.length);
const selectedTracks = computed(() =>
  props.selected.map((id) => allTracks.value.find((track) => track.id === id)).filter((t): t is GpsTrack => !!t)
);
const selectedTrack = computed(() => selectedTracks.value.at(-1) ?? null);
const shownWaypoints = computed(() => props.waypoints.slice(0, MAX_WAYPOINTS));
// on the side of the map, the sections can be folded to their title row, and a list can take the whole panel (the others
// are then folded: their counts stay in sight); under the map, a list only shows all its rows
const side = computed(() => !props.bottom);
const folded = ref(new Set<string>());
const expanded = reactive({ tracks: false, waypoints: false });
const maximized = computed<'tracks' | 'waypoints' | null>(() => {
  if (!side.value) return null;
  if (expanded.tracks && props.overlayTracks.length > ROWS) return 'tracks';
  if (expanded.waypoints && shownWaypoints.value.length > ROWS) return 'waypoints';
  return null;
});
// a section that another one maximized is folded too
const isFolded = (key: string) =>
  side.value && (folded.value.has(key) || (maximized.value !== null && maximized.value !== key));

function toggleFold(key: string) {
  // the title of a section folded by the maximized one brings the panel back to normal
  if (maximized.value && maximized.value !== key) {
    expanded.tracks = expanded.waypoints = false;
    return;
  }
  const next = new Set(folded.value);
  if (!next.delete(key)) next.add(key);
  folded.value = next;
}

function toggleExpanded(key: 'tracks' | 'waypoints') {
  expanded[key] = !expanded[key];
  if (side.value && expanded[key]) {
    // one list at a time takes the panel
    expanded[key === 'tracks' ? 'waypoints' : 'tracks'] = false;
    folded.value = new Set([...folded.value].filter((other) => other !== key));
  }
}
// along a track: how much of it each route follows, those that follow it the most first
const shared = computed(
  () =>
    new Map(
      props.near
        ? props.overlayTracks.map((track) => [track, props.near!.shared(JSON.parse(track.geometry.geom_detail))])
        : []
    )
);
const orderedTracks = computed(() =>
  props.near
    ? [...props.overlayTracks].sort((a, b) => shared.value.get(b)! - shared.value.get(a)!)
    : props.overlayTracks
);
const sharedText = (track: DensityTrack) => formatDistance(shared.value.get(track) ?? 0, $language.current);

// the place of a waypoint on the track, from its start
function alongText(waypoint: C2cDocument) {
  const place = props.near?.nearest(waypointPosition(waypoint), props.reach);
  return place ? `km ${formatNumber(place.along / 1000, $language.current, { maximumFractionDigits: 1 })}` : '';
}

const shownOverlayTracks = computed(() => (expanded.tracks ? orderedTracks.value : orderedTracks.value.slice(0, ROWS)));
const listedWaypoints = computed(() =>
  expanded.waypoints ? shownWaypoints.value : shownWaypoints.value.slice(0, ROWS)
);

const toggleIcon = computed(() =>
  props.bottom ? (collapsed.value ? 'chevron-up' : 'chevron-down') : collapsed.value ? 'chevron-left' : 'chevron-right'
);
// the lists, in one line
const counts = computed(() =>
  [
    $ngettext('%{n} track', '%{n} tracks', trackCount.value),
    $ngettext('%{n} route or outing', '%{n} routes and outings', props.overlayTracks.length),
    ...(props.showWaypoints ? [$ngettext('%{n} waypoint', '%{n} waypoints', props.waypoints.length)] : []),
  ].join(' · ')
);
const importTitle = computed(() =>
  $gettext('Drop GPX, KML, GeoJSON, FIT or TCX files on the map, or import them: they stay in this browser')
);

onMounted(() => void gpsFiles.load());

// --- figures and profile ---

// computed once per track: the figures of a long track take a few milliseconds
const figuresCache = new WeakMap<object, ReturnType<typeof trackFigures>>();
function figuresOf(track: GpsTrack) {
  let figures = figuresCache.get(track.geometry);
  if (!figures) figuresCache.set(track.geometry, (figures = trackFigures(track)));
  return figures;
}

function figuresText(track: GpsTrack) {
  const { distance, heightDiffUp } = figuresOf(track);
  return `${formatDistance(distance * 1000, $language.current)} · +${Math.round(heightDiffUp)} m`;
}

const selectedFigures = computed(() => (selectedTrack.value ? figuresOf(selectedTrack.value) : null));

function formatDuration(seconds: number) {
  const minutes = Math.round(seconds / 60);
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;
}

// ElevationProfile.vue draws the profile of a document: a track is given as the geometry of one
const profileDocument = computed(() => {
  const track = selectedTrack.value;
  if (!track) return null;
  const geometry = trackGeometry3857(track);
  const lines = lineCoordinates(geometry);
  return {
    document_id: 0,
    type: 'o',
    geometry: {
      geom_detail: JSON.stringify(geometry),
      geom: JSON.stringify({ type: 'Point', coordinates: lines[0][0] }),
    },
  } as unknown as C2cDocument;
});

// --- the form of a new outing, its track given in the fragment of its url (prefill-from-query.ts) ---

const outingLocation = computed(() =>
  selectedTrack.value
    ? router.resolve({ name: 'outing-add', params: { lang: $language.current } }).fullPath +
      '#geom=' +
      encodeURIComponent(outingTrackText(selectedTrack.value))
    : ''
);
const outingHref = computed(() => (outingLocation.value ? router.resolve(outingLocation.value).href : undefined));

function createOuting() {
  if (outingLocation.value) void router.push(outingLocation.value);
}

// --- selection ---

function selectTrack(id: string, event: MouseEvent | KeyboardEvent) {
  if (event.ctrlKey || event.metaKey || event.shiftKey) {
    emit(
      'update:selected',
      props.selected.includes(id) ? props.selected.filter((other) => other !== id) : [...props.selected, id]
    );
  } else {
    emit('update:selected', props.selected.length === 1 && props.selected[0] === id ? [] : [id]);
  }
}

// the keyboard, without Ctrl or Shift: adds the track to the selection, or takes it off
function toggleTrack(id: string) {
  emit(
    'update:selected',
    props.selected.includes(id) ? props.selected.filter((other) => other !== id) : [...props.selected, id]
  );
}

function mergeSelected() {
  const previous = [...props.selected];
  // a merge undone (its track could not be stored): the tracks merged selected again, unless the selection changed
  const merged = gpsFiles.merge(selectedTracks.value, () => {
    if (props.selected.length === 1 && props.selected[0] === merged?.id) emit('update:selected', previous);
  });
  if (merged) emit('update:selected', [merged.id]);
}

// --- files ---

function toggleFile(id: string) {
  const next = new Set(collapsedFiles.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  collapsedFiles.value = next;
}

function fitFile(file: GpsFile) {
  emit('fit', lonLatExtent(file.tracks, file.waypoints));
}

function removeFile(file: GpsFile) {
  const ids = new Set(file.tracks.map((track) => track.id));
  gpsFiles.remove(file.id);
  emit(
    'update:selected',
    props.selected.filter((id) => !ids.has(id))
  );
}

function removeTrack(id: string) {
  gpsFiles.removeTrack(id);
  emit(
    'update:selected',
    props.selected.filter((other) => other !== id)
  );
}

// a GPX file named after the file or the track
function download(text: string, name: string) {
  utils.download(text, `${name.replace(/\.[^.]+$/, '') || 'track'}.gpx`, GPX_MIME);
}

function exportTracks(tracks: GpsTrack[], name: string) {
  download(tracksToGpx(tracks), name);
}

function exportFile(file: GpsFile) {
  download(tracksToGpx(file.tracks, file.waypoints), file.name);
}

async function importFiles(fileList: FileList | File[]) {
  const added: GpsFile[] = [];
  for (const file of Array.from(fileList)) {
    const read = await loadGpsFile(file);
    if (read) {
      gpsFiles.add(read);
      added.push(read);
    } else {
      toast({ message: `${file.name}: ${$gettext('No data could be extracted from GPS file')}`, type: 'is-danger' });
    }
  }
  showFiles(added);
}

// files just added: the panel opens on them, the first track is selected, and the map shows them
function showFiles(added: GpsFile[]) {
  if (!added.length) return;
  collapsed.value = false;
  // what was added is in sight: the lists no longer take the panel, "My tracks" and the profile (with the warning that
  // the tracks could not be kept) are unfolded
  expanded.tracks = expanded.waypoints = false;
  folded.value = new Set([...folded.value].filter((key) => key !== 'files' && key !== 'selected'));
  const firstTrack = added.find((file) => file.tracks.length)?.tracks[0];
  if (firstTrack) emit('update:selected', [firstTrack.id]);
  emit(
    'fit',
    lonLatExtent(
      added.flatMap((file) => file.tracks),
      added.flatMap((file) => file.waypoints)
    )
  );
}

/**
 * A file of the page (the track of a route or an outing): added, unless its source is already there, in which case that
 * one is shown
 */
async function addGpsFile(file: GpsFile) {
  // the files kept in this browser are known first: one of them may be this document's
  await gpsFiles.load();
  const existing = file.source ? gpsFiles.files.find((other) => other.source === file.source) : undefined;
  if (existing) {
    // hidden since: it must show on the map
    gpsFiles.update(existing, () => {
      existing.visible = true;
      existing.tracks.forEach((track) => (track.visible = true));
    });
  } else {
    gpsFiles.add(file);
  }
  showFiles([existing ?? file]);
}

function onFileInput(event: Event) {
  const input = event.target as HTMLInputElement;
  // a copy: the list of the input empties with it
  const files = Array.from(input.files ?? []);
  // the same file can be chosen again
  input.value = '';
  if (files.length) void importFiles(files);
}

// a click on a row opens the sheet of the document on the map; the link stays one (Ctrl, Cmd, Shift, middle click:
// its page in another tab)
function openRow(event: MouseEvent, document: C2cDocument | DensityTrack) {
  if (opensInNewTab(event)) return;
  event.preventDefault();
  // the click is not one "outside" the map, which closes a sheet below it
  event.stopPropagation();
  emit('open-document', document);
}

// --- the item hovered on the map, shown in the list ---

const itemElements = new Map<string, HTMLElement>();
function setItemElement(key: string, element: Element | ComponentPublicInstance | null) {
  if (element instanceof HTMLElement) itemElements.set(key, element);
  else itemElements.delete(key);
}

const isHighlighted = (document: Highlightable) =>
  !!props.highlightedDocument &&
  props.highlightedDocument.type === document.type &&
  props.highlightedDocument.document_id === document.document_id;

// the item hovered on the map scrolls into the list, unless the pointer is on the list (it hovers the item itself). One
// that is not in the list (behind "N more…", or the panel is folded) is not shown: nothing opens or moves for it
function reveal(key: string | null) {
  if (!key || collapsed.value || body.value?.matches(':hover')) return;
  itemElements.get(key)?.scrollIntoView({ block: 'nearest' });
}
watch(
  () => props.highlightedUserTrack,
  (id) => reveal(id ? `track:${id}` : null)
);
watch(
  () => props.highlightedDocument,
  (document) => reveal(document?.type ? `${document.type}:${document.document_id}` : null)
);

// the track to show, from the map
watch(
  () => props.selected,
  (ids) => {
    if (ids.length) reveal(`track:${ids.at(-1)}`);
  }
);

defineExpose({ importFiles, addGpsFile });
</script>

<style scoped>
.map-tracks-panel {
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: var(--app-surface);
  color: var(--c2c-text);
  font-size: 0.9rem;
  /* the muted texts and icons (hints, figures, buttons) */
  --panel-muted: var(--c2c-grey);
}

/* the grey of the light theme is too dark on the dark surface */
@media screen {
  html[data-theme='dark'] .map-tracks-panel {
    --panel-muted: var(--app-text-muted);
  }
}

.panel-scope {
  display: flex;
  flex: none;
  margin: 0.75rem 0 0.25rem;
  border: 1px solid var(--c2c-primary);
  border-radius: var(--c2c-radius);
  overflow: hidden;

  button {
    flex: 1;
    padding: 0.35rem;
    border: 0;
    background: none;
    color: var(--c2c-primary-text);
    font: inherit;
    font-size: 0.85rem;
    cursor: pointer;

    &[aria-pressed='true'] {
      background: var(--c2c-primary);
      color: white;
    }

    &:focus-visible {
      outline-offset: -3px;
    }
  }
}

.panel-along {
  flex: none;
  white-space: nowrap;
}

.panel-header {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.4rem 0.5rem;
  border-bottom: 1px solid var(--c2c-grey-lighter);
}

.panel-toggle {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  flex: 1;
  min-width: 0;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.panel-counts {
  margin-left: 0.25rem;
  color: var(--panel-muted);
  font-size: 0.8rem;
  white-space: nowrap;
}

.panel-import {
  position: relative;
  overflow: hidden;
}

.panel-import-input {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: pointer;
}

.panel-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 0.25rem 0.5rem 0.75rem;
}

/* on the side of the map: the figures of the tracks take the height they need, the lists share the rest */
.is-side .panel-body {
  display: flex;
  flex-direction: column;
}

.panel-section + .panel-section {
  margin-top: 0.75rem;
  padding-top: 0.5rem;
  border-top: 1px solid var(--c2c-grey-lighter);
}

.panel-more button {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.1rem 0.25rem;
  border: 0;
  background: none;
  color: var(--c2c-primary-text);
  font: inherit;
  cursor: pointer;
}

.panel-more button:hover {
  text-decoration: underline;
}

.panel-hint {
  color: var(--panel-muted);
  font-size: 0.85rem;
}

.panel-tree .panel-tree {
  margin-left: 1.25rem;
}

.panel-row {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.15rem 0.25rem;
  border-radius: 3px;
}

.panel-track {
  cursor: pointer;
}

.panel-row.is-highlighted {
  background: var(--c2c-hover-background);
}

.panel-row.is-selected {
  outline: 2px solid var(--c2c-primary);
  outline-offset: -2px;
}

.panel-row.is-hidden .panel-name {
  opacity: 0.5;
}

.panel-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.panel-name-button {
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.panel-meta {
  margin-left: 0.25rem;
  color: var(--panel-muted);
  font-size: 0.8rem;
}

.panel-icon-button {
  padding: 0 0.15rem;
  border: 0;
  background: none;
  color: var(--panel-muted);
  cursor: pointer;
}

.panel-icon-button:hover,
.panel-icon-button.is-active {
  color: var(--c2c-text);
}

.panel-icon-button.is-active {
  color: var(--c2c-primary-text);
}

.panel-color {
  width: 1.25rem;
  height: 1.25rem;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
}

.panel-swatch {
  display: inline-block;
  flex: none;
  width: 1.25rem;
  height: 0.4rem;
  border-radius: 2px;
}

/* the colours of the overlays (density-overlays.ts) */
.panel-swatch.is-outing {
  background: #ff9933;
}

.panel-swatch.is-route {
  background: #337ab7;
}

.panel-merge {
  margin-top: 0.4rem;
}

.panel-figures {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 1rem;
  margin-bottom: 0.25rem;
}

.panel-figures dt {
  color: var(--panel-muted);
  font-size: 0.75rem;
}

.panel-figures dd {
  font-weight: bold;
}

/* lower than on the page of a document */
.panel-profile :deep(.elevation-profile-chart) {
  height: 200px;
}

.panel-actions {
  margin-top: 0.5rem;
}
</style>
