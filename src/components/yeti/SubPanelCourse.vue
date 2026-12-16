<template>
  <div class="yeti-subpanel">
    <sub-panel-title><span v-translate>Route</span></sub-panel-title>
    <div class="route-buttons">
      <edit-mode-button is-small icon-only />
      <span v-if="features.length">
        <button class="button is-secondary is-small" :title="$gettext('Delete route')" @click="onRemoveFeatures">
          <fa-icon icon="trash" />
          <span v-translate class="is-sr-only">Delete route</span>
        </button>
        <button class="button is-secondary is-small" :title="$gettext('Fit map to route')" @click="fitMapToFeatures">
          <fa-icon icon="location-crosshairs" />
          <span v-translate class="is-sr-only">Fit map to route</span>
        </button>
      </span>
    </div>
    <div v-if="features.length">
      <div class="columns is-mobile">
        <div class="column">
          <p class="features-title">
            <icon-route class="icon document-icon" />
            <fa-icon icon="pen" class="icon edit-icon" />
            <span
              v-show="!hasFeaturesTitle"
              class="features-title-text features-title-placeholder"
              @click="onEditNewFeaturesTitle"
              v-translate
            >
              Add title…
            </span>
            <span
              v-show="hasFeaturesTitle"
              class="features-title-text features-title-content"
              ref="featuresTitleInput"
              tabindex="0"
              contenteditable
              spellcheck="false"
              @blur="onEditFeaturesTitle"
              @keypress.enter.prevent
              >{{ featuresTitle }}</span
            >
          </p>
        </div>
      </div>
      <div class="ml-5 mb-5">
        <p class="is-size-7 is-italic mb-1 has-text-grey" v-translate>Lines chunks</p>
        <features-list :features="features" />
      </div>
      <dropdown-content class="mb-5">
        <span v-translate>Elevation profile</span>
        <template #content>
          <route-profile v-if="maplibre" />
          <elevation-profile v-else :features="features" />
        </template>
      </dropdown-content>
      <!-- on the shared map, the toolbar of the editor simplifies the lines selected -->
      <simplify-tool v-if="!maplibre" ref="simplifyToolPanel" />
    </div>
    <div v-else class="columns is-vcentered is-mobile">
      <div class="column">
        <p v-translate class="mb-2">No route right now</p>
      </div>
    </div>

    <sub-panel-title><span v-translate>Winter routes</span></sub-panel-title>
    <div v-if="winterRouteLayer" class="columns is-vcentered is-mobile">
      <div class="column">
        <input-checkbox v-model="winterRouteLayer.checked" @change="winterRouteLayer.action">
          <span v-translate>Visible layer</span>
        </input-checkbox>
        <component :is="winterRouteLayer.contentComponent" v-if="winterRouteLayer.checked" class="mt-2" />
      </div>
    </div>

    <div v-if="features.length">
      <sub-panel-title><span v-translate key="export">Export</span></sub-panel-title>
      <div class="columns is-vcentered is-mobile">
        <div class="column">
          <ul class="form-export">
            <li v-for="f of formats" :key="f" class="control is-flex">
              <input
                :id="'format' + f"
                type="radio"
                name="exportFormat"
                class="is-checkradio is-primary"
                :value="f"
                v-model="format"
              />
              <label :for="'format' + f">{{ f }}</label>
            </li>
          </ul>
        </div>
        <div class="column is-narrow">
          <button
            class="button is-primary"
            :class="{ 'is-disabled': validSimplifyTolerance }"
            @click="downloadCourse"
            v-translate
          >
            Export route
          </button>
        </div>
      </div>
    </div>

    <div v-else>
      <sub-panel-title><span v-translate key="import">Import</span></sub-panel-title>
      <div class="buttons">
        <button
          class="button is-primary mr-2"
          :class="{ 'is-loading': loading }"
          :disabled="loading"
          @click="onLoadGpx"
          v-translate
        >
          Upload a GPS track
        </button>
      </div>
      <div class="control upload-button">
        <input ref="gpxFileInput" type="file" @change="uploadGpx" :accept="gpxAccept" />
      </div>
    </div>

    <hr />

    <info type="help">
      <p v-translate>Drawing tips</p>
      <ul class="content-ul">
        <li>
          <translated-parts :message="$gettext('%{action} new lines chunks')">
            <template #action
              ><strong>{{ $gettext('Draw', 'yeti') }}</strong></template
            >
          </translated-parts>
        </li>
        <li>
          <translated-parts :message="$gettext('%{action} last point with the Backspace key')">
            <template #action
              ><strong>{{ $gettext('Delete', 'yeti') }}</strong></template
            >
          </translated-parts>
        </li>
      </ul>
      <p v-translate>On a drawn line</p>
      <ul class="content-ul">
        <li>
          <translated-parts :message="$gettext('%{action} points by moving them')">
            <template #action
              ><strong>{{ $gettext('Edit', 'yeti') }}</strong></template
            >
          </translated-parts>
        </li>
        <li>
          <translated-parts :message="$gettext('%{action} a new point on an existing line')">
            <template #action
              ><strong>{{ $gettext('Create', 'yeti') }}</strong></template
            >
          </translated-parts>
        </li>
        <li>
          <translated-parts :message="$gettext('%{action} with Alt + click')">
            <template #action
              ><strong>{{ $gettext('Delete a point') }}</strong></template
            >
          </translated-parts>
        </li>
        <li>
          <translated-parts :message="$gettext('%{action} with Ctrl + click')">
            <template #action
              ><strong>{{ $gettext('Split line') }}</strong></template
            >
          </translated-parts>
        </li>
      </ul>
      <p v-translate>From the interface</p>
      <ul class="content-ul">
        <li><strong v-translate>Delete a line chunk</strong></li>
        <li>
          <translated-parts :message="$gettext('%{action} to start or load a new one')">
            <template #action
              ><strong>{{ $gettext('Delete route') }}</strong></template
            >
          </translated-parts>
        </li>
      </ul>
    </info>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef } from 'vue';

import DropdownContent from '@/components/yeti/DropdownContent.vue';
import EditModeButton from '@/components/yeti/EditModeButton.vue';
import ElevationProfile from '@/components/yeti/ElevationProfile.vue';
import FeaturesList from '@/components/yeti/FeaturesList.vue';
import Info from '@/components/yeti/Info.vue';
import RouteProfile from '@/components/yeti/RouteProfile.vue';
import SimplifyTool from '@/components/yeti/SimplifyTool.vue';
import SubPanelTitle from '@/components/yeti/SubPanelTitle.vue';
import { yetiMaplibreEnabled } from '@/components/yeti/yeti-maplibre';
import { useYetixStore } from '@/components/yeti/yetix';
import yetixEvents from '@/components/yeti/yetix-events';
import type { RouteLine, SelectorLayer } from '@/components/yeti/yetix-types';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { writeGpx, writeKml } from '@/js/geo/formats';
import { readGpsContent } from '@/js/geo/gps-file-input';
import { geometryFromLonLat } from '@/js/geo/projection';
import isIos from '@/js/is-ios';
import { toast } from '@/js/toast';
import utils from '@/js/utils';

const Yetix = useYetixStore();

const { $dateUtils, $gettext } = useGlobalProperties();

const newFeaturesTitle = ref(false);
const loading = ref(false);
const formats = ['GPX', 'KML'];
const format = ref('GPX');

const featuresTitleInput = useTemplateRef<HTMLElement>('featuresTitleInput');
const simplifyToolPanel = useTemplateRef<{ initialize(): void }>('simplifyToolPanel');
const gpxFileInput = useTemplateRef<HTMLInputElement>('gpxFileInput');
// iOS has no file type for GPX: its picker would grey out GPX files
const gpxAccept = isIos() ? undefined : '.gpx,application/gpx+xml';

const features = computed(() => Yetix.features);
// YetiView read the address, and stored the choice
const maplibre = yetiMaplibreEnabled({});
const featuresTitle = computed(() => Yetix.featuresTitle as string);
const validSimplifyTolerance = computed(() => Yetix.validSimplifyTolerance);
const hasFeaturesTitle = computed(() => !(!featuresTitle.value.length && !newFeaturesTitle.value));
const winterRouteLayer = computed(
  () => (Yetix.overlaysLayersSelector as SelectorLayer[]).filter((layer) => layer.id === 'winter-route')[0]
);

function onEditFeaturesTitle(e: Event) {
  const text = (e.target as HTMLElement).innerText;
  if (!text.length) {
    newFeaturesTitle.value = false;
  }
  Yetix.setFeaturesTitle(text);
}

function onEditNewFeaturesTitle() {
  newFeaturesTitle.value = true;
  nextTick(() => {
    featuresTitleInput.value!.focus();
  });
}

function onLoadGpx() {
  gpxFileInput.value!.click();
}

function onRemoveFeatures() {
  if (confirm($gettext('Confirm delete'))) {
    yetixEvents.emit('removeFeatures');
    // initialize simplify tool (go back to init state)
    simplifyToolPanel.value?.initialize();
  }
}

// the lines of the route a GPS file gives: the lines of its tracks (the segments of a GPX track), of 2 points or more
async function readRoute(fileName: string, content: string) {
  const file = await readGpsContent(fileName, content).catch(() => null);
  const lines: RouteLine[] = (file?.tracks ?? [])
    .flatMap(({ geometry }) => (geometry.type === 'LineString' ? [geometry.coordinates] : geometry.coordinates))
    .filter((line) => line.length >= 2)
    .map((line) => line.map(([lon, lat, ele]) => [lon, lat, ele ?? 0]));
  return lines.length ? { lines, title: file?.tracks[0]?.name || $gettext('GPX file') } : null;
}

async function uploadGpx(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  loading.value = true;
  try {
    // a file that cannot be read: nothing
    const content = await file.text().catch(() => null);
    // a file without a track (iOS lets any file be chosen) keeps the current route
    const route = content === null ? null : await readRoute(file.name, content);
    if (!route) {
      if (content !== null) toast({ message: $gettext('No data could be extracted from GPS file'), type: 'is-danger' });
      return;
    }
    Yetix.setFeatures(route.lines);
    Yetix.setFeaturesTitle(route.title);
    yetixEvents.emit('fit-map-to-features');
  } finally {
    loading.value = false;
    // empty the input, because if user wants to upload same trace change event is not fired
    input.value = '';
  }
}

function setFilename(ext: string) {
  return $dateUtils.toLocalizedString(new Date(), 'YYYY-MM-DD_HH-mm-ss') + ext;
}

// the lines as features of the format, the title on the first, with the coordinates in the web mercator the writers expect
function downloadFeatures(write: typeof writeGpx, extension: string, mimetype: string) {
  const content = write(
    features.value.map((line, i) => ({
      name: i === 0 ? featuresTitle.value : undefined,
      geometry: geometryFromLonLat({ type: 'LineString', coordinates: line }),
    })),
    { decimals: 7 }
  );
  utils.download(content, setFilename(extension), mimetype + ';charset=utf-8');
}

function downloadCourse() {
  if (validSimplifyTolerance.value) {
    return window.alert($gettext('Action is disabled. You must confirm simplified geometry first.'));
  }
  if (format.value === 'GPX') {
    downloadFeatures(writeGpx, '.gpx', 'application/gpx+xml');
  } else if (format.value === 'KML') {
    downloadFeatures(writeKml, '.kml', 'application/vnd.google-earth.kml+xml');
  }
}

function fitMapToFeatures() {
  yetixEvents.emit('fit-map-to-features');
}
</script>

<style scoped>
.features-title {
  display: flex;
  line-height: 1.4;
}

.features-title-text {
  min-width: 100px;
  border: solid 1px transparent;
  border-radius: 2px;
  padding: 2px 2em 2px 2px;
  box-decoration-break: clone;

  &:hover,
  &:focus {
    border-color: var(--c2c-grey-light);
  }
}

.features-title-placeholder {
  font-style: italic;
}

.features-title-content {
  font-weight: bold;
}

.icon {
  margin-top: 2px;
}

.edit-icon {
  order: 1;
  opacity: 0;
  margin-left: -1.5em;
  pointer-events: none;
  transform: scale(0.75);
}

.features-title:hover .edit-icon {
  opacity: 0.75;
}

.document-icon {
  margin-right: 3px;
}

.upload-button {
  position: relative;
}

input[type='file'] {
  opacity: 0; /* invisible but it's there! */
  width: 100%;
  height: 100%;
  position: absolute;
  top: 0;
  left: 0;
  cursor: pointer;
}

/* the formats wrap when the panel is too narrow for them side by side */
.form-export {
  display: flex;
  flex-wrap: wrap;
  column-gap: 0.5rem;
}

.control {
  align-items: center;

  .is-checkradio[type='radio'] + label {
    line-height: 1.2rem;
  }
}

.buttons {
  line-height: 2.5rem;
}

.route-buttons {
  position: absolute;
  right: 0;
  top: 0.75rem;
  z-index: 1;
}
</style>
