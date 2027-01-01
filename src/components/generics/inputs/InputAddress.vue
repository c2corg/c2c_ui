<template>
  <div :class="['control', { fullwidth: fullwidth }]">
    <div class="from-container">
      <div class="autocomplete-container" @focusout="handleBlur">
        <input
          class="from-address"
          :class="[{ 'prevent-zoom-on-ios': isIos }]"
          v-model="localData.address"
          @input="onInput"
          @focus="onFocus"
          :placeholder="placeholder"
          autocomplete="address-line1"
        />
        <!-- the places chosen before, in this browser: the favourites first -->
        <div v-if="showSavedPlaces" class="autocomplete-results saved-places">
          <ul>
            <li v-for="place in savedPlaces" :key="placeKey(place)" @mousedown="selectPlace(place)">
              <span class="saved-place-text">
                <span>{{ place.label }}</span>
                <span v-if="place.hubName" class="saved-place-hub">{{ place.hubName }}</span>
              </span>
              <button
                type="button"
                class="saved-place-action"
                :class="{ 'is-favourite': isFavourite(place) }"
                :aria-label="isFavourite(place) ? $gettext('Remove from favourites') : $gettext('Add to favourites')"
                :title="isFavourite(place) ? $gettext('Remove from favourites') : $gettext('Add to favourites')"
                @mousedown.stop.prevent
                @click.stop="toggleFavourite(place)"
              >
                <fa-icon :icon="isFavourite(place) ? 'star' : ['far', 'star']" aria-hidden="true" />
              </button>
              <button
                v-if="!isFavourite(place)"
                type="button"
                class="saved-place-action"
                :aria-label="$gettext('Forget')"
                :title="$gettext('Forget')"
                @mousedown.stop.prevent
                @click.stop="forgetPlace(place)"
              >
                <fa-icon icon="xmark" aria-hidden="true" />
              </button>
            </li>
          </ul>
        </div>
        <div
          class="autocomplete-results"
          v-else-if="localData.showAddressPropositions && localData.addressPropositions?.length > 0"
        >
          <ul>
            <li
              v-for="(proposition, index) in localData.addressPropositions"
              :key="index"
              @mousedown="selectAddress(proposition)"
            >
              {{ formatProposition(proposition) }}
            </li>
          </ul>
        </div>
      </div>
      <button
        v-if="selectedPlace"
        type="button"
        class="geolocalisation favourite"
        :class="{ 'is-favourite': isFavourite(selectedPlace) }"
        :aria-label="isFavourite(selectedPlace) ? $gettext('Remove from favourites') : $gettext('Add to favourites')"
        :title="isFavourite(selectedPlace) ? $gettext('Remove from favourites') : $gettext('Add to favourites')"
        @click="toggleFavourite(selectedPlace)"
      >
        <fa-icon :icon="isFavourite(selectedPlace) ? 'star' : ['far', 'star']" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="geolocalisation"
        @click="useCurrentLocation"
        :aria-label="$gettext('Use current location')"
      >
        <img class="geolocalisation-img" src="@/assets/img/boxes/geoloc.svg" alt="geoloc" />
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';

import { default as c2c } from '@/js/apis/c2c';
import photon from '@/js/apis/photon';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { toLonLat } from '@/js/geo/projection';
import { getPosition } from '@/js/geolocation';
import isIosDevice from '@/js/is-ios';
import {
  forgetPlace,
  isFavourite,
  type Place,
  placeKey,
  rememberPlace,
  toggleFavourite,
  useRecentPlaces,
} from '@/js/recent-places';
import { toast } from '@/js/toast';

type Proposition = {
  type?: string;
  geometry: { type?: string; coordinates: number[] };
  properties?: Record<string, string | undefined>;
  address?: string;
  // chosen among the places kept in this browser: what is known of it (its town, its transport hub)
  place?: Place;
};

const props = defineProps({
  fullwidth: {
    type: Boolean,
    default: false,
  },
  placeholder: {
    type: String,
    default: '',
  },
  showAddressPropositions: {
    type: Boolean,
    default: false,
  },
  defaultAddress: {
    type: [Object, String],
    default: null,
  },
});

const emit = defineEmits(['update:props']);

const { $gettext, $language, $user } = useGlobalProperties();

/** Format address proposition rendered by Photon */
function formatProposition(proposition: Proposition) {
  // already formatted: an address chosen before, or given by the page (the address of an Itinévert search)
  if (proposition.address) {
    return proposition.address;
  }
  const properties = proposition.properties || {};
  const coords = proposition.geometry?.coordinates;
  if (Object.keys(properties).length === 0) {
    if (coords?.length >= 2) {
      return `${coords[0].toFixed(4)}, ${coords[1].toFixed(4)}`;
    }
    return '';
  }

  let formattedAddress = properties.name || '';

  if (properties.housenumber) {
    formattedAddress = `${formattedAddress} ${properties.housenumber}`;
  }

  if (properties.street) {
    formattedAddress = `${formattedAddress} ${properties.street}`;
  }

  if (properties.city) {
    formattedAddress = `${formattedAddress}${formattedAddress ? ', ' : ''}${properties.city}`;
  }

  if (properties.postcode) {
    formattedAddress = `${formattedAddress} ${properties.postcode}`;
  }

  if (properties.country) {
    formattedAddress = `${formattedAddress}${formattedAddress ? ', ' : ''}${properties.country}`;
  }

  return formattedAddress;
}

const localData = reactive({
  address: props.defaultAddress ? formatProposition(props.defaultAddress as Proposition) : '',
  selectedAddress: '' as Proposition | '',
  addressPropositions: [] as Proposition[],
  showAddressPropositions: props.showAddressPropositions,
  coordinates: null as number[] | null,
});
let searchTimeout: ReturnType<typeof setTimeout> | undefined;

const isIos = isIosDevice();

const { recent, favourites, reload: reloadPlaces } = useRecentPlaces();
const savedPlaces = computed(() => [...favourites.value, ...recent.value.filter((place) => !isFavourite(place))]);
// the field has the focus, and what it shows was not typed since (a short text either): the places kept are proposed
const focused = ref(false);
const typed = ref(false);
const showSavedPlaces = computed(
  () => focused.value && (!typed.value || (localData.address?.length ?? 0) < 3) && savedPlaces.value.length > 0
);

// the address chosen, as a place to add to the favourites
const selectedPlace = computed<Place | null>(() => {
  const selected = localData.selectedAddress || undefined;
  const coordinates = selected?.geometry?.coordinates;
  // the text edited since is no longer the address of the coordinates
  if (!coordinates || coordinates.length < 2 || !localData.address || selected?.address !== localData.address) {
    return null;
  }
  return { label: localData.address, lon: coordinates[0], lat: coordinates[1] };
});

function onFocus() {
  reloadPlaces();
  focused.value = true;
  typed.value = false;
  localData.showAddressPropositions = true;
}

function onInput() {
  typed.value = true;
  searchAddressPropositions();
}

function notifyParent() {
  emit('update:props', localData.selectedAddress);
}

watch(() => localData.selectedAddress, notifyParent);

// an address given after the field is shown (the trip planner of a route, prefilled from a search): shown in the field
watch(
  () => props.defaultAddress,
  (address) => {
    if (address && !focused.value) {
      localData.address = formatProposition(address as Proposition);
    }
  }
);

/**
 * Build a feature with point geom being lon lat
 *
 * @param coords [lon, lat]
 */
function buildFeatureFromCoords(coords: number[]): Proposition {
  return {
    type: 'Feature',
    geometry: {
      type: 'Point',
      coordinates: coords,
    },
    properties: {},
  };
}

/** Transforms a point's coordinates (longitude and latitude) into an address with photon */
async function reverseGeocode(lon: number, lat: number, remember: boolean) {
  try {
    const response = await photon.reverseGeocodeUserLocation(lon, lat, $language.current!);
    const data = await response.json();

    selectAddress(data.features?.[0] ?? buildFeatureFromCoords([lon, lat]), remember);
  } catch (error) {
    console.warn('Error during reverse geolocation:', error);
    selectAddress(buildFeatureFromCoords([lon, lat]), remember);
  }
}

/** Try to use geolocation from browser */
async function useCurrentLocation() {
  let position;
  try {
    position = await getPosition($gettext);
  } catch (error) {
    toast({ message: (error as Error).message, type: 'is-warning' });
    return;
  }
  localData.coordinates = [position.longitude, position.latitude];
  await reverseGeocode(position.longitude, position.latitude, true);
}

/** If the user is authenticated and has entered their address in their profile, it is put in the address field */
async function loadUserAddressIfLoggedIn() {
  if (!$user.isLogged) return;

  try {
    const { data } = await c2c.userProfile.getProfile($user.id!);
    const geom = data.geometry?.geom;
    if (!geom) return;

    const geomData = JSON.parse(geom);
    if (geomData.type !== 'Point' || !geomData.coordinates) return;

    const [x, y] = geomData.coordinates;
    const [lon, lat] = toLonLat([x, y]);

    localData.coordinates = [lon, lat];
    // filled in, not chosen: not kept as a recent place
    await reverseGeocode(lon, lat, false);
  } catch (error) {
    console.warn('Error loading user location:', error);
  }
}

/** Look for address propositions to display them for autocompleting */
function searchAddressPropositions() {
  clearTimeout(searchTimeout);

  if (localData.address?.length < 3) {
    localData.showAddressPropositions = false;
    localData.addressPropositions = [];
    localData.selectedAddress = '';
    return;
  }

  searchTimeout = setTimeout(async () => {
    try {
      const response = await photon.getPropositions(localData.address, $language.current!);
      localData.addressPropositions = response.data.features.slice(0, 6) || [];
      localData.showAddressPropositions = localData.addressPropositions?.length > 0;
    } catch (error) {
      console.warn('Error searching for addresses:', error);
      localData.addressPropositions = [];
    }
  }, 600);
}

/** Short delay to allow selection before hiding suggestions, but for a focus staying in the field (its buttons) */
function handleBlur(event: FocusEvent) {
  const container = event.currentTarget as Node | null;
  if (event.relatedTarget instanceof Node && container?.contains(event.relatedTarget)) {
    return;
  }
  setTimeout(() => {
    localData.showAddressPropositions = false;
    focused.value = false;
  }, 200);
}

/** Takes selected address proposition; a place chosen by the user is kept among the recent ones */
function selectAddress(proposition: Proposition, remember = true) {
  localData.address = formatProposition(proposition);
  localData.selectedAddress = proposition;
  localData.selectedAddress.address = localData.address;
  localData.coordinates = proposition.geometry.coordinates;
  localData.showAddressPropositions = false;
  focused.value = false;
  const [lon, lat] = proposition.geometry.coordinates ?? [];
  if (remember && Number.isFinite(lon) && Number.isFinite(lat)) {
    rememberPlace({ ...proposition.place, label: localData.address, lon, lat });
  }
}

/** Takes a place kept in this browser */
function selectPlace(place: Place) {
  selectAddress({
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [place.lon, place.lat] },
    properties: { name: place.label },
    place,
  });
}

onMounted(async () => {
  if (props.defaultAddress === null) {
    // Loads a user's address to put it directly into the 'address' field
    await loadUserAddressIfLoggedIn();
  }
});

onBeforeUnmount(() => {
  clearTimeout(searchTimeout);
});
</script>

<style scoped>
.prevent-zoom-on-ios {
  font-size: 16px;
}

.from-container {
  display: flex;
  align-items: center;
  position: relative;
  border: 1px solid var(--c2c-grey-lighter);
  border-radius: 10px;
  background-color: var(--c2c-white);
  transition: all 0.2s ease;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.05);

  &:focus-within {
    border-color: var(--c2c-color-base-c2c);
    box-shadow: 0 0 0 3px rgba(0, 0, 0, 0.1);
  }

  .autocomplete-container {
    width: 100%;
    position: relative;

    .from-address {
      width: 100%;
      border: none;
      outline: none;
      background-color: transparent;
      padding: 8px 34px 8px 10px;
      color: var(--c2c-grey-darker);
      text-overflow: ellipsis;
      white-space: nowrap;
      overflow: hidden;

      &::placeholder {
        color: var(--c2c-input-placeholder-color);
      }
    }

    .autocomplete-results {
      position: absolute;
      top: calc(100% + 5px);
      left: 0;
      right: 0;
      background-color: var(--c2c-white);
      border: 1px solid var(--c2c-grey-lighter);
      border-radius: 10px;
      box-shadow: 0px 4px 10px rgba(0, 0, 0, 0.1);
      z-index: 10;
      max-height: 220px;
      overflow-y: auto;
      scrollbar-width: thin;
      scrollbar-color: var(--c2c-grey-light) var(--c2c-white-ter);

      ul {
        list-style: none;
        padding: 0;
        margin: 0;

        li {
          padding: 10px 14px;
          font-size: 14px;
          color: var(--c2c-grey-darker);
          transition:
            background 0.2s ease,
            color 0.2s ease;

          &:hover {
            background-color: var(--c2c-white-ter);
            cursor: pointer;
            color: var(--c2c-grey-darker);
          }

          &:not(:last-child) {
            border-bottom: 1px solid var(--c2c-grey-lightest);
          }
        }
      }
    }
  }

  .geolocalisation {
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 10px;
    background-color: var(--c2c-white);
    height: 32px;
    width: 32px;
    margin-left: 6px;
    cursor: pointer;
    transition: background 0.2s ease;
    border: 0px;

    &:hover {
      background-color: var(--c2c-grey-lightest);
    }

    .geolocalisation-img {
      height: 16px;
      width: 16px;
    }
  }
}

.saved-places ul li {
  display: flex;
  align-items: center;
  gap: 0.5rem;

  .saved-place-text {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
  }

  .saved-place-hub {
    font-size: 12px;
    color: var(--c2c-grey-dark);
  }
}

.saved-place-action {
  border: 0;
  background: none;
  padding: 2px 4px;
  cursor: pointer;
  color: var(--c2c-grey);

  &:hover {
    color: var(--c2c-grey-darker);
  }
}

.saved-place-action.is-favourite,
.geolocalisation.favourite.is-favourite {
  color: var(--c2c-secondary);
}

.geolocalisation.favourite {
  color: var(--c2c-grey);
  margin-left: 0;
}

.fullwidth {
  width: 100%;
}

/* the dark theme of the app (src/stores/app-settings.ts, App.vue): a dark field and list, as the inputs of Bulma */
@media screen {
  html[data-theme='dark'] .from-container {
    background-color: var(--app-dark-field);
    border-color: var(--app-dark-border);

    .autocomplete-container {
      .from-address {
        color: var(--app-dark-text);
      }

      .autocomplete-results {
        background-color: var(--app-dark-surface);
        border-color: var(--app-dark-border);
        scrollbar-color: var(--app-text-muted) var(--app-dark-surface);

        ul li {
          color: var(--app-dark-text);

          .saved-place-hub {
            color: var(--app-text-muted);
          }

          &:hover {
            background-color: var(--app-dark-surface-hover);
            color: var(--c2c-white);
          }

          &:not(:last-child) {
            border-bottom-color: var(--app-dark-border-light);
          }
        }
      }
    }

    .geolocalisation {
      background-color: var(--app-dark-field);

      &:hover {
        background-color: var(--app-dark-surface-hover);
      }
    }
  }
}
</style>
