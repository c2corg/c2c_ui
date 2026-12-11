<template>
  <section class="section favourites-view">
    <html-header :title="$gettext('Favourites')" />
    <div class="container">
      <header class="favourites-header">
        <h1 class="title is-4">{{ $gettext('Favourites') }}</h1>
        <button
          type="button"
          class="button is-text new-folder"
          :title="$gettext('New folder')"
          :aria-label="$gettext('New folder')"
          @click="createFolder"
        >
          <fa-icon icon="folder-plus" />
        </button>
      </header>
      <p class="is-size-7 has-text-grey status-line">{{ statusLine }}</p>

      <!-- logged out: favourites on this device only, which a browser may clear -->
      <div v-if="!favourites.isLogged" class="box device-only">
        <p>
          {{ $gettext('Saved on this device only.') }}
          {{ $gettext('Create an account to find your favourites on all your devices.') }}
          <template v-if="iosBrowser">
            {{ $gettext('On iPhone, also install the app: Safari clears the data of a site not opened for 7 days.') }}
          </template>
        </p>
        <!-- the outing drafts of the device stay their author's (src/stores/outing-queue.ts) -->
        <p v-if="queue.onDevice" class="mt-2">
          {{ $ngettext('%{n} outing draft on this device.', '%{n} outing drafts on this device.', queue.onDevice) }}
          <router-link :to="{ name: 'drafts' }">{{ $gettext('Sign in to see yours.') }}</router-link>
        </p>
        <div class="buttons mt-3">
          <router-link
            :to="{ name: 'auth', query: { signup: null, redirect: $route.fullPath } }"
            class="button is-primary is-small"
          >
            {{ $gettext('Create an account') }}
          </router-link>
          <router-link :to="{ name: 'auth', query: { redirect: $route.fullPath } }" class="button is-small">
            {{ $gettext('Log in') }}
          </router-link>
        </div>
      </div>

      <!-- one list, one set of folders: the filter answers the one question that matters, does it open without a network -->
      <div class="buttons filter-chips">
        <button
          type="button"
          class="button is-small is-rounded"
          :class="{ 'is-primary': filter === 'all' }"
          :aria-pressed="filter === 'all'"
          @click="filter = 'all'"
        >
          {{ $gettext('All') }}&nbsp;<span class="chip-count">{{ rows.length }}</span>
        </button>
        <button
          type="button"
          class="button is-small is-rounded"
          :class="{ 'is-primary': filter === 'offline' }"
          :aria-pressed="filter === 'offline'"
          @click="filter = 'offline'"
        >
          <fa-icon icon="arrow-down" />&nbsp;{{ $gettext('Offline') }}&nbsp;<span class="chip-count">{{
            offlineRows.length
          }}</span>
        </button>
        <!-- the map of the favourite routes is the list of the routes filtered on them, with its own filters -->
        <router-link
          v-if="favourites.isLogged && $user.id && hasRoutes"
          :to="{ name: 'routes', query: { u: $user.id } }"
          class="button is-small is-primary routes-map"
        >
          <fa-icon icon="map" />&nbsp;{{ $gettext('Routes on the map') }}
        </router-link>
      </div>

      <!-- to find one among many: a text, the document types, an order -->
      <div v-if="rows.length" class="favourites-tools">
        <div class="control has-icons-left search-field">
          <input
            v-model="search"
            class="input is-small"
            type="search"
            :placeholder="$gettext('Search in my favourites')"
            :aria-label="$gettext('Search in my favourites')"
          />
          <span class="icon is-small is-left"><fa-icon icon="search" /></span>
        </div>
        <!-- one button for the two orders: it shows the current one, a tap gives the other -->
        <button
          type="button"
          class="button is-small order-toggle"
          :aria-label="
            order === 'alphabetical'
              ? $gettext('A to Z: sort recent first')
              : $gettext('Recent first: sort from A to Z')
          "
          @click="order = order === 'alphabetical' ? 'recent' : 'alphabetical'"
        >
          <fa-icon :icon="order === 'alphabetical' ? 'arrow-down-a-z' : 'history'" />
          <span>&nbsp;{{ order === 'alphabetical' ? $gettext('A to Z') : $gettext('Recent first') }}</span>
        </button>
      </div>
      <div v-if="types.length > 1" class="buttons type-chips" role="group" :aria-label="$gettext('Document types')">
        <button
          v-for="item of types"
          :key="item.type"
          type="button"
          class="button is-small is-rounded"
          :class="{ 'is-primary is-light': chosenTypes.includes(item.type) }"
          :aria-pressed="chosenTypes.includes(item.type)"
          @click="toggleType(item.type)"
        >
          <icon-document :document-type="item.type" />&nbsp;{{
            $filters.uppercaseFirstLetter($gettext(item.type + 's'))
          }}
          &nbsp;<span class="chip-count">{{ item.count }}</span>
        </button>
      </div>

      <div v-if="filtering && !shown.length" class="has-text-centered empty-state">
        <p class="subtitle is-6 has-text-grey">{{ $gettext('No favourite matches.') }}</p>
        <button type="button" class="button is-small" @click="clearFilters">{{ $gettext('Clear the filters') }}</button>
      </div>

      <div v-else-if="!shown.length && !needNetwork.length" class="has-text-centered empty-state">
        <fa-icon icon="bookmark" size="3x" class="has-text-grey-lighter" />
        <p class="title is-5 mt-4">
          {{ filter === 'offline' ? $gettext('No topo saved offline') : $gettext('No favourite yet') }}
        </p>
        <p class="subtitle is-6 has-text-grey">
          {{
            filter === 'offline'
              ? $gettext('Tap the download button of a favourite to take it to the mountain.')
              : $gettext('Open a route, a waypoint or an outing, and tap the bookmark at the top.')
          }}
        </p>
        <router-link :to="{ name: 'routes' }" class="button is-primary">{{
          $gettext('Browse the topoguide')
        }}</router-link>
      </div>

      <template v-else>
        <section v-for="group of groups" :key="group.folder?.id ?? ''" class="favourites-group">
          <header class="favourites-group-header">
            <button type="button" class="favourites-group-toggle" @click="toggleGroup(group.folder)">
              <fa-icon :icon="isCollapsed(group.folder) ? 'chevron-right' : 'chevron-down'" fixed-width />
              <fa-icon :icon="group.folder ? 'folder' : 'list'" class="has-text-primary" />
              <span class="favourites-group-name">{{ group.folder?.name ?? $gettext('No folder') }}</span>
              <span class="tag is-light">{{ group.rows.length }}</span>
              <!-- a pack of the day with a topo to download again: seen before leaving -->
              <span
                v-if="attentionCount(group.rows)"
                class="tag is-light"
                :class="attentionUrgent(group.rows) ? 'is-danger' : 'is-warning'"
                :title="$gettext('Topos to download again')"
              >
                <fa-icon icon="triangle-exclamation" />&nbsp;{{ attentionCount(group.rows) }}
              </span>
            </button>
            <template v-if="group.folder">
              <button
                type="button"
                class="button is-text is-small"
                :title="$gettext('Rename folder')"
                @click="renameFolder(group.folder)"
              >
                <fa-icon icon="edit" />
              </button>
              <button
                type="button"
                class="button is-text is-small"
                :title="$gettext('Delete folder')"
                @click="removeFolder(group.folder)"
              >
                <fa-icon icon="trash" />
              </button>
            </template>
          </header>

          <template v-if="!isCollapsed(group.folder)">
            <favourite-card
              v-for="row of group.rows"
              :key="row.favourite.type + row.favourite.id"
              :row="row"
              @download="download(row)"
              @actions="actionsOf = row"
            />
          </template>
        </section>

        <!-- without a network: the favourites that do not open, out of the way -->
        <section v-if="needNetwork.length" class="favourites-group need-network">
          <header class="favourites-group-header">
            <button type="button" class="favourites-group-toggle" @click="needNetworkOpen = !needNetworkOpen">
              <fa-icon :icon="needNetworkOpen ? 'chevron-down' : 'chevron-right'" fixed-width />
              <fa-icon icon="wifi" />
              <span class="favourites-group-name">{{ $gettext('Need a network') }} ({{ needNetwork.length }})</span>
            </button>
          </header>
          <template v-if="needNetworkOpen">
            <favourite-card
              v-for="row of needNetwork"
              :key="row.favourite.type + row.favourite.id"
              :row="row"
              @download="download(row)"
              @actions="actionsOf = row"
            />
          </template>
        </section>
      </template>

      <div v-if="filter === 'offline' && offlineRows.length" class="remove-all-offline">
        <button type="button" class="button is-small" @click="removeAllOfflineCopies">
          <fa-icon icon="trash" />&nbsp;{{ $gettext('Remove all offline copies') }} ({{ formatSize(offlineBytes) }})
        </button>
        <p class="is-size-7 has-text-grey mt-1">{{ $gettext('They stay in your favourites.') }}</p>
      </div>

      <!-- phones without a network: the game for the hut, a discreet line (src/pwa/schuss-offline.ts) -->
      <p
        v-if="filter === 'offline' && !offline.online && appSettings.isMobileShell"
        class="is-size-7 has-text-centered mt-4"
      >
        {{ $gettext('Waiting for the network?') }}
        <router-link :to="{ name: 'schuss' }">{{ $gettext('Play Schuss, a small ski game') }}</router-link>
      </p>

      <!-- a shared computer: the copies of the other people only take space, their titles are theirs -->
      <div v-if="favourites.othersCopies.length" class="remove-all-offline">
        <p class="is-size-7 has-text-grey">
          {{ $gettext('Offline copies of other people on this device') }}: {{ favourites.othersCopies.length }} ({{
            formatSize(othersBytes)
          }})
        </p>
        <button type="button" class="button is-small mt-1" @click="removeOthersCopies">
          <fa-icon icon="trash" />&nbsp;{{ $gettext('Free this space') }}
        </button>
      </div>
    </div>

    <!-- the actions of one favourite -->
    <modal-card ref="actionsModal" @hide="actionsOf = null">
      <template #title>{{ actionsOf?.favourite.title }}</template>
      <template v-if="actionsOf">
        <div class="field">
          <label class="label is-small" for="favourite-folder">{{ $gettext('Folder') }}</label>
          <div class="select is-small is-fullwidth">
            <select
              id="favourite-folder"
              :value="actionsOf.favourite.folderId ?? ''"
              @change="moveTo(actionsOf, ($event.target as HTMLSelectElement).value)"
            >
              <option value="">{{ $gettext('No folder') }}</option>
              <option v-for="folder of favourites.folders" :key="folder.id" :value="folder.id">
                {{ folder.name }}
              </option>
            </select>
          </div>
        </div>
        <div class="buttons favourite-actions">
          <button
            type="button"
            class="button is-fullwidth"
            :disabled="!offline.online || isBusy(actionsOf)"
            @click="download(actionsOf, true)"
          >
            <fa-icon :icon="actionsOf.entry ? 'rotate' : 'download'" />&nbsp;{{
              actionsOf.entry ? $gettext('Download again') : $gettext('Save offline')
            }}
          </button>
          <button
            v-if="actionsOf.entry"
            type="button"
            class="button is-fullwidth"
            @click="removeOfflineCopy(actionsOf)"
          >
            <fa-icon icon="trash" />&nbsp;{{ $gettext('Remove the offline copy') }}
            <template v-if="actionsOf.entry.assets?.bytes">
              {{ $gettext('(frees %{size})', { size: formatSize(actionsOf.entry.assets.bytes) }) }}
            </template>
          </button>
          <button type="button" class="button is-fullwidth is-danger is-light" @click="remove(actionsOf)">
            <fa-icon icon="bookmark" />&nbsp;{{ $gettext('Remove from favourites') }}
          </button>
        </div>
      </template>
      <template #footer>
        <button type="button" class="button" @click="actionsModal?.hide()">{{ $gettext('Close') }}</button>
      </template>
    </modal-card>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, useTemplateRef, watch } from 'vue';
import { useRoute } from 'vue-router';

import FavouriteCard from './FavouriteCard.vue';
import {
  copyStateOf,
  filterRows,
  formatSize,
  groupsOf,
  rowsOf,
  sortRows,
  typesOf,
  type FavouriteOrder,
  type FavouriteRow,
} from './favourite-rows';

import ModalCard from '@/components/generics/modals/ModalCard.vue';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { usePullRefresh } from '@/js/composables/pull-refresh';
import { notify, notifyWithAction, toast } from '@/js/toast';
import install, { devicePlatform } from '@/pwa/install';
import { useAppSettingsStore } from '@/stores/app-settings';
import { useFavouritesStore, type FavouriteFolder } from '@/stores/favourites';
import { useOfflineStore } from '@/stores/offline';
import { useOutingQueueStore } from '@/stores/outing-queue';
import { useSyncedPreferencesStore } from '@/stores/synced-preferences';

defineOptions({ name: 'FavouritesView' });

const { $gettext, $ngettext, $language, $user } = useGlobalProperties();

const favourites = useFavouritesStore();
const offline = useOfflineStore();
const appSettings = useAppSettingsStore();
const queue = useOutingQueueStore();
// what another tab or device changed meanwhile
usePullRefresh(() => Promise.all([favourites.refresh(), queue.refresh()]).catch(() => {}));

// Safari on iOS clears the data of a site not opened for 7 days, unless it is installed
const iosBrowser = computed(() => devicePlatform() === 'ios' && !install.installed);

const rows = computed(() => rowsOf(favourites.favourites, favourites.copyOf));
const offlineRows = computed(() => rows.value.filter((row) => row.entry));
const offlineBytes = computed(() =>
  offlineRows.value.reduce((total, row) => total + (row.entry?.assets?.bytes ?? 0), 0)
);

const othersBytes = computed(() =>
  favourites.othersCopies.reduce((total, entry) => total + (entry.assets?.bytes ?? 0), 0)
);

const statusLine = computed(() => {
  if (!favourites.isLogged) {
    return $gettext('On this device only');
  }
  if (!offline.online) {
    return $gettext('Changes sync when the network is back');
  }
  const synced = $gettext('Synced with your account');
  return offlineBytes.value
    ? `${synced} · ${$gettext('%{size} offline on this device', { size: formatSize(offlineBytes.value, $language.current) })}`
    : synced;
});

// without a network, what opens without one; and from the reminder of the topos to download again (?tab=offline)
const filter = ref<'all' | 'offline'>(!offline.online || useRoute().query['tab'] === 'offline' ? 'offline' : 'all');
watch(
  () => offline.online,
  (online) => {
    if (!online) {
      filter.value = 'offline';
    }
  }
);
// the order is the user's choice, on all their devices (src/stores/synced-preferences.ts); the text and the types are
// for this visit
const syncedPreferences = useSyncedPreferencesStore();
const order = computed<FavouriteOrder>({
  get: () => syncedPreferences.get<FavouriteOrder>('favourites.order') ?? 'alphabetical',
  set: (value) => syncedPreferences.set('favourites.order', value),
});
const search = ref('');
const chosenTypes = ref<string[]>([]);
// the types of the site that can be favourites, in the order of its menus
const TYPE_ORDER = ['route', 'waypoint', 'outing', 'article', 'book', 'xreport'];
const types = computed(() => typesOf(rows.value, TYPE_ORDER));
const filtering = computed(() => !!search.value.trim() || chosenTypes.value.length > 0);
function toggleType(type: string) {
  chosenTypes.value = chosenTypes.value.includes(type)
    ? chosenTypes.value.filter((item) => item !== type)
    : [...chosenTypes.value, type];
}
function clearFilters() {
  search.value = '';
  chosenTypes.value = [];
}
// the button of the map: only with routes among the favourites
const hasRoutes = computed(() => rows.value.some((row) => row.favourite.type === 'route'));

const shown = computed(() =>
  sortRows(
    filterRows(filter.value === 'offline' ? offlineRows.value : rows.value, search.value, chosenTypes.value),
    order.value,
    $language.current
  )
);
// without a network, in the Offline filter: the favourites that do not open, in a folded group
const needNetwork = computed(() =>
  filter.value === 'offline' && !offline.online
    ? sortRows(
        filterRows(
          rows.value.filter((row) => !row.entry),
          search.value,
          chosenTypes.value
        ),
        order.value,
        $language.current
      )
    : []
);
const needNetworkOpen = ref(false);
// filtered, the empty folders would only be noise
const groups = computed(() => groupsOf(shown.value, favourites.folders, filter.value === 'all' && !filtering.value));

const collapsed = ref(new Set<string>());
const isCollapsed = (folder: FavouriteFolder | null) => collapsed.value.has(folder?.id ?? '');
function toggleGroup(folder: FavouriteFolder | null) {
  const key = folder?.id ?? '';
  if (!collapsed.value.delete(key)) {
    collapsed.value.add(key);
  }
}
// the copies to download again, not counting those being downloaded; light red when one is incomplete or very old
const stateOf = (row: FavouriteRow) => copyStateOf(row.entry, isBusy(row)) ?? 'fresh';
const attentionCount = (groupRows: FavouriteRow[]) => groupRows.filter((row) => stateOf(row) !== 'fresh').length;
const attentionUrgent = (groupRows: FavouriteRow[]) =>
  groupRows.some((row) => ['very-old', 'incomplete'].includes(stateOf(row)));

onMounted(() => {
  // files the browser may have cleared since the start of the app
  void offline.checkAssets();
});

const failed = () => toast({ message: $gettext('An error occurred, please try again'), type: 'is-danger' });
const needsNetwork = () => notify($gettext('This needs a network: try again once online.'), 'is-warning');

// the actions of one favourite, in a dialog
const actionsModal = useTemplateRef<InstanceType<typeof ModalCard>>('actionsModal');
const actionsOf = ref<FavouriteRow | null>(null);
watch(actionsOf, (row) => {
  if (row) {
    actionsModal.value?.show();
  }
});
function closeActions() {
  actionsModal.value?.hide();
  actionsOf.value = null;
}

const isBusy = (row: FavouriteRow) => offline.isDownloading(row.favourite.type, row.favourite.id);
const docOf = (row: FavouriteRow) => ({
  type: row.favourite.type,
  id: row.favourite.id,
  title: row.favourite.title,
  lang: row.favourite.lang ?? $language.current ?? 'fr',
});

async function download(row: FavouriteRow, fromActions = false) {
  if (fromActions) {
    closeActions();
  }
  try {
    await favourites.saveOffline(docOf(row));
    notify($gettext('Saved offline'), 'is-success');
  } catch {
    notify($gettext('Download failed: check the network and try again'), 'is-warning');
  }
}

async function moveTo(row: FavouriteRow, folderId: string) {
  closeActions();
  await favourites.move(row.favourite.type, row.favourite.id, folderId || null).catch(failed);
}

async function removeOfflineCopy(row: FavouriteRow) {
  closeActions();
  await favourites.removeOfflineCopy(row.favourite.type, row.favourite.id).catch(failed);
}

async function remove(row: FavouriteRow) {
  closeActions();
  const { type, id, folderId } = row.favourite;
  // its offline copy goes too, which an undo would not bring back
  if (row.entry && !window.confirm($gettext('Remove from favourites? Its offline copy is removed too.'))) {
    return;
  }
  try {
    await favourites.remove(type, id);
  } catch {
    return failed();
  }
  if (!row.entry) {
    notifyWithAction($gettext('Removed from favourites.'), $gettext('Undo'), () =>
      favourites.add(docOf(row), folderId).catch(failed)
    );
  }
}

async function removeOthersCopies() {
  if (
    window.confirm($gettext('Remove the offline copies of the other people? They will have to download them again.'))
  ) {
    await favourites.removeOthersCopies().catch(failed);
  }
}

async function removeAllOfflineCopies() {
  if (window.confirm($gettext('Remove all offline copies? They stay in your favourites.'))) {
    await favourites.removeAllOfflineCopies().catch(failed);
  }
}

// the folders of the account need a network
const folderAction = async (action: () => Promise<unknown>) => {
  if (favourites.isLogged && !offline.online) {
    return needsNetwork();
  }
  await action().catch(failed);
};

async function createFolder() {
  const name = window.prompt($gettext('Folder name'))?.trim();
  if (name) {
    await folderAction(() => favourites.createFolder(name));
  }
}

async function renameFolder(folder: FavouriteFolder) {
  const name = window.prompt($gettext('Folder name'), folder.name)?.trim();
  if (name && name !== folder.name) {
    await folderAction(() => favourites.renameFolder(folder.id, name));
  }
}

async function removeFolder(folder: FavouriteFolder) {
  if (window.confirm($gettext('Delete this folder? Its favourites go back to No folder.'))) {
    await folderAction(() => favourites.removeFolder(folder.id));
  }
}
</script>

<style scoped>
.favourites-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;

  .title {
    margin-bottom: 0;
  }

  .new-folder {
    font-size: 1.25rem;
  }
}

.status-line {
  margin-bottom: 1rem;
}

.filter-chips .chip-count {
  opacity: 0.75;
}

.favourites-tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 0.5rem;

  /* as wide as a title, not the whole page */
  .search-field {
    flex: 0 1 16rem;
    min-width: 10rem;
  }
}

/* All / Offline on the left, the map of the routes on the right */
.filter-chips .routes-map {
  margin-left: auto;
}

.type-chips {
  margin-bottom: 0.25rem;

  .chip-count {
    opacity: 0.75;
  }
}

.empty-state {
  padding: 2rem 0;
}

.favourites-group {
  margin-bottom: 1rem;
}

.favourites-group-header {
  display: flex;
  align-items: center;
}

.favourites-group-toggle {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 0.5rem;
  padding: 0.5rem 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
}

/* they do not open without a network */
.need-network {
  opacity: 0.55;
}

.remove-all-offline {
  margin-top: 1.5rem;
}

.favourite-actions {
  flex-direction: column;
  align-items: stretch;
}
</style>
