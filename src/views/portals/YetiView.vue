<template>
  <!-- eslint-disable no-irregular-whitespace -->
  <div>
    <div class="section yeti-app">
      <html-header title="YETI" />
      <div class="box yeti-overlay" v-if="showDisclaimer">
        <yeti-article class="yeti-article--disclaimer" :article="articles.disclaimer"></yeti-article>
        <form action="#" @submit="onSubmitDisclaimer">
          <input-checkbox v-model="checkDisclaimer">
            <span v-translate>I read and understood the interest and limitations of YETI</span>
          </input-checkbox>
          <button class="button is-primary" :disabled="!checkDisclaimer" v-translate>Launch YETI</button>
        </form>
      </div>

      <div class="box yeti-overlay" v-if="$route.params.page === 'faq'">
        <p><router-link to="." v-translate>Go back to YETI</router-link></p>
        <yeti-article class="yeti-article--disclaimer" :article="articles.disclaimer"></yeti-article>
        <yeti-article :article="articles.faq"></yeti-article>
      </div>

      <div class="columns yeti-content fills-window-from-tablet">
        <div class="column is-5-tablet is-4-widescreen form-container">
          <div class="columns is-mobile is-justify-content-space-between mb-5">
            <div class="is-flex is-align-items-center yeti-title">
              <h1 class="ml-3 mr-1 px-2 has-text-weight-bold has-background-primary has-text-white">YETI</h1>
              <p class="has-text-primary">Préparez votre course</p>
            </div>
            <ul class="column is-narrow pb-0">
              <li>
                <router-link
                  class="is-block yetitabs-link"
                  :to="{ name: 'yeti', params: { ...$route.params, page: 'faq' }, query: $route.query }"
                  v-translate
                >
                  FAQ?
                </router-link>
              </li>
            </ul>
          </div>
          <div class="columns mb-0 is-mobile">
            <tabs ref="yetiTabsElement" :tabs="yetiTabs" />
          </div>
          <div class="box">
            <panel :index="0">
              <!-- the shared map puts its layer panel here -->
              <div :id="YETI_LAYER_PANEL_ID" />
            </panel>
            <panel :index="1">
              <validation-button
                class="is-hidden-mobile yeti-validation--top"
                :current-error="currentError"
                :loading="promise"
                @click="compute"
                tabindex="-1"
              />
              <sub-panel-bra />
              <sub-panel-methods @warn-about-method-bra="warnAboutMethodBra" />
              <validation-button
                v-show="method.type"
                class="yeti-validation--bottom"
                :current-error="currentError"
                :loading="promise"
                @click="compute"
              />
            </panel>

            <panel :index="2">
              <sub-panel-course />
            </panel>

            <panel :index="3">
              <sub-panel-meteo />
            </panel>

            <panel v-if="selectedBulletin" :index="bulletinTabIndex">
              <bulletin-detail :selected="selectedBulletin" @close="closeBulletin" />
              <region-stations class="yeti-subpanel" :region-id="selectedBulletin.regionId" :now="openedAt">
                <template #title>
                  <sub-panel-title>{{ $gettext('Weather stations') }}</sub-panel-title>
                </template>
              </region-stations>
              <p class="yeti-conditions-link">
                <router-link :to="{ name: 'conditions' }">
                  <fa-icon icon="table" />
                  <span class="ml-1">{{ $gettext('Conditions of all the regions') }}</span>
                </router-link>
              </p>
            </panel>
          </div>

          <div class="box yeti-logos">
            <div class="columns is-mobile is-vcentered">
              <div class="column has-text-centered">
                <a href="http://www.geodata-paris.fr">
                  <picture class="yeti-logo-geodata-light">
                    <source srcset="@/assets/img/yeti/logo-geodataparis.webp" type="image/webp" />
                    <source srcset="@/assets/img/yeti/logo-geodataparis.avif" type="image/avif" />
                    <img src="@/assets/img/yeti/logo-geodataparis.jpg" alt="Logo Géodata Paris" />
                  </picture>
                  <!-- the white version of the logo, from the graphic charter of the school. The style shows one of them,
                  not the script: the page prints in the light theme (hence no lazy loading of the other one) -->
                  <picture class="yeti-logo-geodata-dark">
                    <source srcset="@/assets/img/yeti/logo-geodataparis-white.webp" type="image/webp" />
                    <img src="@/assets/img/yeti/logo-geodataparis-white.png" alt="Logo Géodata Paris" />
                  </picture>
                </a>
              </div>
              <div class="column has-text-centered">
                <petzl-logo />
              </div>
            </div>
          </div>
        </div>

        <yeti-map ref="yetiMapView" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import {
  computed,
  defineAsyncComponent,
  onBeforeUnmount,
  onMounted,
  provide,
  ref,
  shallowRef,
  useTemplateRef,
  watch,
} from 'vue';
import { useRoute, useRouter } from 'vue-router';

import RegionStations from '@/components/weather-stations/RegionStations.vue';
import { useWeatherStations, weatherStationList } from '@/components/weather-stations/use-weather-stations';
import YetiArticle from '@/components/yeti/Article.vue';
import BulletinDetail from '@/components/yeti/BulletinDetail.vue';
import Panel from '@/components/yeti/Panel.vue';
import SubPanelBra from '@/components/yeti/SubPanelBra.vue';
import SubPanelCourse from '@/components/yeti/SubPanelCourse.vue';
import SubPanelMeteo from '@/components/yeti/SubPanelMeteo.vue';
import SubPanelMethods from '@/components/yeti/SubPanelMethods.vue';
import SubPanelTitle from '@/components/yeti/SubPanelTitle.vue';
import Tabs from '@/components/yeti/Tabs.vue';
import ValidationButton from '@/components/yeti/ValidationButton.vue';
import { YETI_LAYER_PANEL_ID } from '@/components/yeti/yeti-map-settings';
import { useYetixStore } from '@/components/yeti/yetix';
import yetixEvents from '@/components/yeti/yetix-events';
import type { YetiTab } from '@/components/yeti/yetix-types';
import http, { type HttpError, type HttpResponse } from '@/js/apis/http';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { type Extent, extentToLonLat } from '@/js/geo/projection';
import { scrollBehavior } from '@/js/reduced-motion';
import { replaceRoute } from '@/js/replace-route';
import { getPreferences } from '@/js/vue-plugins/local-storage';
import { useSyncedPreferencesStore } from '@/stores/synced-preferences';

const Yetix = useYetixStore();

defineOptions({ name: 'Yeti' });

const YETI_URL_BASE =
  'https://api.ensg.eu/yeti-wps?request=Execute&service=WPS&version=1.0.0&identifier=Yeti&datainputs=';

// the disclaimer accepted is kept on all the devices of the user (src/stores/synced-preferences.ts)
const syncedPreferences = useSyncedPreferencesStore();
const DISCLAIMER_ACCEPTED = 'yeti.disclaimer_accepted';

// accepted before, in the local storage of this device only: moved to the synced preferences
const formerPreferences = getPreferences('Yeti');
formerPreferences.reload();
if (formerPreferences.get('yeti-disclaimer')) {
  syncedPreferences.set(DISCLAIMER_ACCEPTED, true);
  formerPreferences.remove('yeti-disclaimer');
}

type FormError = 'area' | 'zoom' | 'bra' | 'altitude' | 'method' | 'method_bra';

const { $gettext } = useGlobalProperties();

// the weather stations of the massif of the bulletin: the list is asked for when a bulletin is first opened
provide(weatherStationList, useWeatherStations());
// their values are old or not as of when the page was opened
const openedAt = Date.now();

// the shared map (C2cMap), in its own chunk
const YetiMap = defineAsyncComponent(() => import('@/components/yeti/YetiMap.vue'));

// the map gives the extent of its view
const yetiMapView = useTemplateRef<{ getExtent: (projection?: string) => Extent }>('yetiMapView');

// shown until accepted, here or on another device of the user
const showDisclaimer = computed(() => !syncedPreferences.get<boolean>(DISCLAIMER_ACCEPTED));
const checkDisclaimer = ref(false);

const articles = {
  faq: {
    id: 1257569,
    title: 'FAQ',
  },
  disclaimer: {
    id: 1257571,
    title: $gettext('Disclaimer'),
  },
};

const formError = ref<FormError | null>();
const currentError = ref<string>();

const promise = shallowRef<Promise<void>>();

const validMinimumMapZoom = computed(() => Yetix.VALID_MINIMUM_MAP_ZOOM);
const dangerMaxWhenMrd = computed(() => Yetix.DANGER_MAX_WHEN_MRD);
const bra = computed(() => Yetix.bra);
const method = computed(() => Yetix.method);
const mapZoom = computed(() => Yetix.mapZoom);
const areaOk = computed(() => Yetix.areaOk);
const hasFeatures = computed(() => Yetix.hasFeatures);
const featuresLength = computed(() => Yetix.features.length);
const selectedBulletin = computed(() => Yetix.selectedBulletin);
const yetiTabsElement = useTemplateRef<InstanceType<typeof Tabs>>('yetiTabsElement');
// not named tabs: it would hide the <tabs> component
const yetiTabs = computed(() => Yetix.tabs);
const localTabs = computed(() => {
  const tabs: YetiTab[] = [];

  // layer tab
  const tabLayer: YetiTab = {
    id: 'layer',
    icon: 'layer-group',
    title: $gettext('Layers'),
  };
  tabs.push(tabLayer);

  // risk tab
  const tabRisk: YetiTab = {
    id: 'risk',
    name: $gettext('Risk'),
    icon: 'bolt',
  };
  tabs.push(tabRisk);

  // route tab
  const tabRoute: YetiTab = {
    id: 'route',
    name: $gettext('My outing'),
    icon: 'route',
  };
  if (hasFeatures.value) {
    tabRoute.counter = {
      text: featuresLength.value,
      title: $gettext('Route on map'),
    };
  }
  tabs.push(tabRoute);

  // meteo tab
  const tabMeteo: YetiTab = {
    id: 'meteo',
    name: $gettext('Meteo'),
    icon: 'sun',
  };
  tabs.push(tabMeteo);

  // bulletin tab, once a bulletin is opened from the map
  if (selectedBulletin.value) {
    tabs.push({
      id: 'bulletin',
      name: $gettext('Bulletin'),
      icon: 'mountain',
      title: selectedBulletin.value.name,
    });
  }

  return tabs;
});
const bulletinTabIndex = computed(() => localTabs.value.findIndex((tab) => tab.id === 'bulletin'));
const errors = computed(() => ({
  area: {
    simple: $gettext('Area not covered'),
    full: $gettext(
      'Current map view is not covered by YETI. Only french mountains are as of now (determined by a dashed stroke).'
    ),
  },
  method: {
    simple: $gettext('Missing method'),
    full: $gettext('Please select a method before computing.'),
  },
  method_bra: {
    simple: $gettext('Conflicting method and danger'),
    full: $gettext('The MRD method (beginner) is allowed when danger is 3 maximum. Choose another method: MRE or MRP.'),
  },
  bra: {
    simple: $gettext('Missing danger level'),
    full: $gettext('Please set danger level as specified on avalanche bulletin for the specific area.'),
  },
  altitude: {
    simple: $gettext('Missing altitude'),
    full: $gettext(
      'Altitude is mandatory when danger high and low are different. Please set altitude as specified on avalanche bulletin for the specific area.'
    ),
  },
  zoom: {
    simple: $gettext('Area too large'),
    full: $gettext('Current map view is too large. Please zoom to level %{zoom}.', { zoom: validMinimumMapZoom.value }),
  },
  ok: $gettext('Seems fine! :)'),
  yeti: $gettext('Service is inactive right now'),
  yeti_prefix: 'YETI Service: ',
  yeti_unauthorized: $gettext('You have to be authorized. Please contact administrators of the service if interested.'),
}));
const isBraMax = computed(
  () => (bra.value.high ?? 0) > dangerMaxWhenMrd.value || (bra.value.low ?? 0) > dangerMaxWhenMrd.value
);
const mrdIsNotApplicable = computed(() => isBraMax.value && method.value.type === 'mrd');
const isValidMapZoom = computed(() => mapZoom.value >= validMinimumMapZoom.value);

watch(
  [
    () => bra.value.low,
    () => bra.value.altiThreshold,
    () => bra.value.isDifferent,
    () => method.value.type,
    () => method.value.potentialDanger,
    mapZoom,
    areaOk,
  ],
  check
);
watch(localTabs, (tabs) => Yetix.setTabs(tabs), { deep: true });

// a bulletin opened from the map, the one already in the tab included: show its tab, above the map on small screens
watch(
  selectedBulletin,
  (bulletin) => {
    if (bulletin) {
      Yetix.setActiveTab(bulletinTabIndex.value);
      (yetiTabsElement.value?.$el as HTMLElement | undefined)?.scrollIntoView({
        behavior: scrollBehavior(),
        block: 'nearest',
      });
    }
  },
  { flush: 'post' }
);

function closeBulletin() {
  Yetix.setActiveTab(0);
  Yetix.setSelectedBulletin(null);
}

// before the next page is set up: its maps show their own overlays, not those of Yeti
onBeforeUnmount(() => Yetix.leave());
// tmp: set default values for persistent state
Yetix.setDefault();
// remove all previous events (navigating from other c2c pages)
yetixEvents.all.clear();

// build tabs: here, after setDefault() resets them, then on each change of localTabs
Yetix.setTabs(localTabs.value);

// The open tab is in the URL, for a link to share it: ?tab=meteo, or ?bulletin=FR-03 for the tab of a bulletin, which
// the avalanche box of a route page links to as well. Neither for the first tab
const route = useRoute();
const router = useRouter();

const linkedBulletin = route.query.bulletin;
if (typeof linkedBulletin === 'string' && /^[A-Z]{2}(-[A-Za-z0-9-]+)?$/.test(linkedBulletin)) {
  Yetix.setSelectedBulletin({ regionId: linkedBulletin, name: '' });
  Yetix.setTabs(localTabs.value);
}
const linkedTab = selectedBulletin.value ? 'bulletin' : route.query.tab;
const linkedTabIndex = localTabs.value.findIndex((tab) => tab.id === linkedTab);
Yetix.setActiveTab(Math.max(linkedTabIndex, 0));

const tabQuery = computed(() => {
  const id = localTabs.value[Yetix.activeTab]?.id;
  return {
    tab: id === 'layer' || id === 'bulletin' ? undefined : id,
    bulletin: id === 'bulletin' ? selectedBulletin.value?.regionId : undefined,
  };
});

// also after another navigation of this page dropped them from the URL (the link back from the FAQ)
function writeTabToUrl() {
  // leaving for another page: its URL is not ours
  if (route.name !== 'yeti') return;
  const { tab, bulletin } = tabQuery.value;
  if (route.query.tab === tab && route.query.bulletin === bulletin) return;
  // the map may write its view at the same time
  void replaceRoute(router, { query: { ...route.query, tab, bulletin }, hash: route.hash }, writeTabToUrl);
}
watch([() => tabQuery.value.tab, () => tabQuery.value.bulletin, () => route.query], writeTabToUrl);

onMounted(() => {
  check();
});

function check() {
  if (!areaOk.value) {
    formError.value = 'area';
  } else if (!isValidMapZoom.value) {
    formError.value = 'zoom';
  } else if (!bra.value.high) {
    formError.value = 'bra';
  } else if (bra.value.low && bra.value.high !== bra.value.low && !bra.value.altiThreshold) {
    formError.value = 'altitude';
  } else if (!method.value.type) {
    formError.value = 'method';
  } else if (mrdIsNotApplicable.value) {
    formError.value = 'method_bra';
  } else if (bra.value.isDifferent && (!bra.value.low || !bra.value.high)) {
    formError.value = 'bra';
  } else {
    formError.value = null;
  }
  // also
  // verif if bra = 4, method MRD forbidden
  if (mrdIsNotApplicable.value) {
    Yetix.setMethod('type', null);
  }

  // then set errors
  setCurrentError();
}

function warnAboutMethodBra(item: string) {
  if (item === 'mrd' && isBraMax.value) {
    window.alert(errors.value.method_bra.full);
  }
}

function setCurrentError() {
  if (formError.value) {
    // the zoom error, with its figures: one sentence
    currentError.value =
      formError.value === 'zoom'
        ? $gettext('Area too large (current zoom: %{zoom}, needed: %{minimum})', {
            zoom: mapZoom.value,
            minimum: validMinimumMapZoom.value,
          })
        : errors.value[formError.value]['simple'];
  } else {
    currentError.value = errors.value['ok'];
  }
}

function compute() {
  if (formError.value) {
    window.alert(errors.value[formError.value]['full']);
    return;
  }

  const extent = yetiMapView.value!.getExtent('EPSG:3857');
  const extendedExtent = extendExtent(extent);

  const yetiUrl = getYetiUrl(extendedExtent);

  // first, set data to null (will remove last one)
  Yetix.setYetiData(null);

  // fetch img
  promise.value = http
    .get<string>(yetiUrl)
    .then((result) => onYetiResult(result, extendedExtent))
    .catch(onYetiError);
}

function extendExtent(extent: Extent): Extent {
  const extendedFactor = Math.min(0.5, (mapZoom.value - validMinimumMapZoom.value) / 6);
  const extendedValue = Math.max(extent[2] - extent[0], extent[3] - extent[1]) * extendedFactor;
  return [extent[0] - extendedValue, extent[1] - extendedValue, extent[2] + extendedValue, extent[3] + extendedValue];
}

function onYetiResult(result: HttpResponse<string>, extendedExtent: Extent) {
  Yetix.setYetiData(result.data);
  Yetix.setYetiExtent(extendedExtent);

  promise.value = undefined;
}

function onYetiError(err: HttpError<string>) {
  promise.value = undefined;

  let errorText = errors.value['yeti'];

  // no response on a network error
  if (err.response?.status === 400) {
    const xml = new DOMParser().parseFromString(err.response.data, 'text/xml');
    errorText = [...xml.getElementsByTagName('ExceptionText')].map((_) => _.textContent).join(' ');
  }

  if (err.response?.status === 403) {
    errorText = errors.value['yeti_unauthorized'];
  }

  window.alert(errors.value['yeti_prefix'] + errorText);
}

function getYetiUrl(extent: Extent) {
  // project extent
  const bbox = extentToLonLat(extent);

  // set bra.low / altiThreshold
  const braLow = bra.value.isDifferent ? bra.value.low : bra.value.high;
  const braAltiThreshold = bra.value.isDifferent ? bra.value.altiThreshold : 0;

  // mre
  const compass =
    method.value.type === 'mre' && method.value.orientation.length !== 0
      ? 'none,' + method.value.orientation.join(',').toLowerCase()
      : 'none';

  // mrp
  const potentialDanger = method.value.type === 'mrp' ? method.value.potentialDanger : 0;
  const wetSnow = method.value.type === 'mrp' ? method.value.wetSnow : false;
  const groupSize = method.value.type === 'mrp' ? Math.floor(method.value.groupSize) : 0;

  // create url
  let result = YETI_URL_BASE;
  result += `methode=${method.value.type};`;
  result += `bbox=${bbox[0]},${bbox[1]},${bbox[2]},${bbox[3]};`;
  result += `risque_haut=${bra.value.high};`;
  result += `risque_bas=${braLow};`;
  result += `seuil_alti=${braAltiThreshold}`;

  // specific parameters based on method
  if (method.value.type === 'mre') {
    result += `;rdv=${compass}`;
  } else if (method.value.type === 'mrp') {
    result += `;potentiel_danger=${potentialDanger};`;
    result += `neige_mouillee=${wetSnow};`;
    result += `taille_groupe=${groupSize}`;
  }

  return result;
}

function onSubmitDisclaimer() {
  syncedPreferences.set(DISCLAIMER_ACCEPTED, true);
}
</script>

<style scoped>
@import '@/assets/css/media.css';

.yeti-app {
  position: relative;
  padding: 0.75rem;
}

.yeti-title {
  margin-top: calc(0.75rem + 2px);
}

/* from the tablet width, the form and the map take the window under the navigation (.fills-window, App.vue) */
@media screen and (--c2c-min-tablet) {
  .yeti-content {
    .form-container {
      max-width: 450px;
      height: calc(100% - 0.75rem);
      overflow: auto;
    }
  }
}

.yeti-validation--top {
  position: absolute;
  right: 0;
  top: 0.75rem;
  width: 55%;
  z-index: 1;
}

.yeti-validation--bottom {
  margin-top: 1rem;
}

.yeti-conditions-link {
  margin: 0.5rem 0;
  font-size: var(--c2c-size-7);
  text-align: right;
}

.yeti-logos {
  box-shadow: none;
  background: none;
  mix-blend-mode: multiply;
}

.yeti-logo-geodata-dark {
  display: none;
}

/* the logos on the dark page: the one of Petzl has its own dark rule (PetzlLogo), the one of Géodata Paris its own white
   version */
@media screen {
  html[data-theme='dark'] .yeti-logos {
    background: none;
    box-shadow: none;
    mix-blend-mode: screen;

    .yeti-logo-geodata-light {
      display: none;
    }

    .yeti-logo-geodata-dark {
      display: inline;
    }
  }
}

.yeti-overlay {
  position: absolute;
  z-index: 10;
  top: 0.75rem;
  right: 0;
  left: 0;
  min-height: 100%;

  & ~ .yeti-content {
    visibility: hidden;
  }
}
</style>

<style>
/* Not scoped styles */
.yeti-app {
  .input-orientation {
    width: 120px;
    height: 120px;
  }

  /* a11y of forms */
  *:focus-visible {
    scroll-margin: 100px;
  }
  .is-checkradio[type='checkbox'],
  .is-checkradio[type='radio'] {
    display: block;
    clip-path: inset(50%);
  }
  .is-checkradio[type='radio'].is-primary:focus-visible + label::before,
  .is-checkradio[type='checkbox'].is-primary:focus-visible + label::before {
    border-color: var(--c2c-primary);
  }
  .is-checkradio[type='radio'].is-primary:focus + label::before,
  .is-checkradio[type='checkbox'].is-primary:focus + label::before {
    outline: none;
  }

  /* customization of forms */
  .select select,
  .input {
    border: none;
    box-shadow: 0 0 0 1px var(--c2c-grey-lighter);
  }
  .select select:hover,
  .select select:focus,
  .input:hover,
  .input:focus {
    box-shadow: 0 0 0 2px var(--c2c-primary);
  }
  .is-checkradio[type='checkbox'] + label::after {
    border-right-width: 3px;
    border-bottom-width: 3px;
    border-color: white !important;
    /* decimal rem = integer pixels */
    /* 0.357 = 5px, 0.429 = 6px, 0.571 = 8px, 0.714 = 10px */
    width: 0.429rem !important;
    height: 0.714rem !important;
    top: 0.357rem !important;
    left: 0.571rem !important;
    transform: rotate(45deg) scale(0);
  }
  .is-checkradio[type='checkbox']:checked + label::after {
    transform: rotate(45deg) scale(1);
    border-color: white !important;
  }
  .is-checkradio[type='radio'] + label::after {
    width: 0.5rem !important;
    height: 0.5rem !important;
    top: 0.5rem !important;
    left: 0.5rem !important;
    transform: scale(0);
  }
  .is-checkradio[type='radio']:checked + label::after {
    transform: scale(1);
    background-color: white !important;
  }
  .is-checkradio[type='checkbox']:checked + label::before,
  .is-checkradio[type='radio']:checked + label::before {
    background: var(--c2c-primary);
    border-color: var(--c2c-primary) !important;
  }
  .is-checkradio:hover:not([disabled]) + label::before,
  .is-checkradio:focus + label::before {
    border-width: 2px;
  }
  .is-checkradio:focus-visible + label::before {
    box-shadow: 0 0 0 2px var(--c2c-secondary);
  }

  .button.is-small {
    border-radius: 4px;
  }
}
</style>
