<template>
  <nav
    class="is-size-5"
    :class="{
      'has-background-warning': siteConfiguration.urls.name != 'prod',
      'with-ad': largeAd,
    }"
  >
    <dfm-ad-large v-if="largeAd" />

    <div class="navigation-end" :class="{ 'is-search-shown': !hideSearchInput }">
      <router-link
        :to="HELP_ROUTE"
        class="navigation-item has-text-centered"
        :class="{ 'is-hidden-mobile': !hideSearchInput }"
        :title="$filters.uppercaseFirstLetter($gettext('help'))"
      >
        <icon-help fixed-width />
        <span class="navigation-label is-hidden-mobile"> {{ $filters.uppercaseFirstLetter($gettext('help')) }} </span>
      </router-link>
      <div ref="searchInputContainer" class="search-input-container">
        <input-document
          ref="searchInput"
          class="navigation-item search-input"
          :class="{ 'is-hidden-mobile': hideSearchInput }"
          :document-type="['waypoint', 'route', 'article', 'book']"
          propose-creation
          link-options
          show-more-results-link
          clear-input-on-toggle
          @update:model-value="go"
        />

        <div class="navigation-item is-hidden-tablet" :class="{ 'is-hidden-mobile': !hideSearchInput }">
          <span class="button" @click="showSearchInput">
            <fa-icon icon="search" />
          </span>
        </div>
      </div>

      <div
        v-if="siteConfiguration.isBackendSelectable"
        class="navigation-item is-hidden-mobile"
        :title="'This page may contains bugs or incomplete features'"
      >
        <fa-icon icon="bug" size="lg" class="has-text-danger" />
      </div>

      <div
        v-if="siteConfiguration.isBackendSelectable"
        class="navigation-item dropdown is-hoverable is-hidden-mobile backend-menu"
        @mouseenter="loadBackendsHealth"
        @focusin="loadBackendsHealth"
      >
        <div class="dropdown-trigger">
          <fa-icon icon="database" />
        </div>
        <div class="dropdown-menu">
          <div class="dropdown-content">
            <button
              type="button"
              v-for="(urlsConfiguration, i) of Object.values(siteConfiguration.urlsConfigurations)"
              :key="i"
              class="dropdown-item is-size-5"
              :class="{ 'is-active': urlsConfiguration.name === siteConfiguration.urls.name }"
              @click="setUrlsConfiguration(urlsConfiguration.name)"
            >
              <span>{{ urlsConfiguration.name }}</span>
              <template v-if="backendsHealth[urlsConfiguration.name]">
                <small
                  v-if="backendsHealth[urlsConfiguration.name]!.ok"
                  class="backend-version"
                  :title="backendHealthTitle(backendsHealth[urlsConfiguration.name]!)"
                >
                  {{ backendHealthText(backendsHealth[urlsConfiguration.name]!) }}
                </small>
                <small v-else class="backend-version has-text-danger">
                  {{ backendHealthText(backendsHealth[urlsConfiguration.name]!) }}
                </small>
              </template>
            </button>
          </div>
        </div>
      </div>

      <div class="navigation-item">
        <join-us-link class="has-text-centered button c2c-color" :class="{ 'is-hidden-mobile': !hideSearchInput }">
          <icon-join-us fixed-width />
          <span class="navigation-label is-hidden-mobile">{{
            $filters.uppercaseFirstLetter($gettext('Join us'))
          }}</span>
        </join-us-link>
      </div>

      <div class="navigation-item">
        <dropdown-button class="add-button" ref="addDocumentMenu">
          <template #button>
            <span class="button is-success" :class="{ 'is-non-production-backend': isNonProductionBackend }">
              <fa-icon icon="plus" />
            </span>
          </template>
          <add-link
            v-for="documentType of ADDABLE_TYPES"
            :key="documentType"
            :document-type="documentType"
            class="dropdown-item is-size-5 is-ellipsed"
            @click="addDocumentMenu!.isActive = false"
          >
            <icon-document :document-type="documentType" fixed-width />
            <span>
              {{ $filters.uppercaseFirstLetter($documentUtils.getCreationTitle(documentType)) }}
            </span>
          </add-link>
        </dropdown-button>
      </div>

      <div v-if="!$user.isLogged" class="navigation-item">
        <login-button class="is-link">
          <span class="is-hidden-touch" v-translate>Login</span>
          &nbsp;
          <fa-icon icon="sign-in-alt" />
        </login-button>
      </div>

      <div v-else class="navigation-item">
        <dropdown-button ref="userMenu">
          <template #button>
            <span class="button user-menu-button" :title="$user.name ?? undefined">
              <span
                class="forum-avatar"
                :class="{
                  'has-notifications': forumLinks.some((link) => link.kind === 'notifications'),
                  'has-messages': forumLinks.some((link) => link.kind === 'messages'),
                }"
              >
                <img width="24" height="24" alt="Avatar" :src="forum.getUserAvatarUrl($user.forumUsername ?? '', 24)" />
                <!-- placed like on the forum: messages on the left, other notifications on the right -->
                <span
                  v-for="link of forumLinks"
                  :key="link.kind"
                  class="forum-badge is-on-avatar"
                  :class="'is-' + link.kind"
                  aria-hidden="true"
                >
                  {{ badgeText(link.count) }}
                </span>
              </span>
              <span v-for="link of forumLinks" :key="link.kind" class="is-sr-only">
                {{ link.text }}: {{ link.count }}
              </span>
              <span class="navigation-label has-text-weight-bold is-hidden-mobile"> &nbsp;{{ $user.name }} </span>
            </span>
          </template>

          <template v-if="forumLinks.length">
            <a
              v-for="link of forumLinks"
              :key="link.kind"
              :href="link.href"
              target="_blank"
              rel="noopener"
              class="dropdown-item is-size-5 forum-link"
              @click="userMenu!.isActive = false"
            >
              <fa-icon :icon="link.icon" fixed-width />
              <span>{{ link.text }}</span>
              <span class="forum-badge" :class="'is-' + link.kind">{{ link.count }}</span>
            </a>
            <hr class="dropdown-divider" />
          </template>

          <router-link
            v-for="item of userMenuLinks"
            :key="item.key"
            :to="item.to"
            class="dropdown-item is-size-5"
            @click="userMenu!.isActive = false"
          >
            <component :is="item.iconComponent || 'fa-icon'" :icon="item.icon" fixed-width />
            <span>
              {{ item.text }}
            </span>
            <span v-if="item.count" class="tag is-rounded is-warning is-light ml-2">{{ item.count }}</span>
          </router-link>

          <hr class="dropdown-divider" />

          <button type="button" class="dropdown-item is-size-5" @click="signout()">
            <fa-icon icon="sign-out-alt" />
            <span>&nbsp;</span>
            <span v-translate>Logout</span>
          </button>
        </dropdown-button>
      </div>
      <!-- logged out: the language, and what the user menu offers to anyone (favourites of the device, settings) -->
      <div v-if="!$user.isLogged" class="navigation-item">
        <dropdown-button ref="settingsMenu">
          <template #button>
            <button class="button" :aria-label="$gettext('Settings')">
              <fa-icon icon="gear" />
              <span>&nbsp;{{ $language.current }}</span>
            </button>
          </template>
          <button
            type="button"
            v-for="(language, key) in $language.availableUI"
            :key="key"
            class="dropdown-item is-size-5"
            :class="{ 'is-active': key == $language.current }"
            @click="$language.setCurrent(key)"
          >
            {{ language }}
          </button>
          <hr class="dropdown-divider" />
          <router-link
            :to="{ name: 'offline' }"
            class="dropdown-item is-size-5"
            @click="settingsMenu!.isActive = false"
          >
            <fa-icon icon="bookmark" fixed-width />
            <span>{{ $gettext('Favourites') }}</span>
          </router-link>
          <router-link
            :to="{ name: 'settings' }"
            class="dropdown-item is-size-5"
            @click="settingsMenu!.isActive = false"
          >
            <fa-icon icon="gears" fixed-width />
            <span>{{ $gettext('Settings') }}</span>
          </router-link>
        </dropdown-button>
      </div>
    </div>
  </nav>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, reactive, ref, shallowRef, useTemplateRef, watch } from 'vue';
import { isNavigationFailure, useRoute, useRouter } from 'vue-router';

import DfmAdLarge from './DfmAdLarge.vue';

import IconHelp from '@/components/generics/icons/IconHelp.vue';
import IconJoinUs from '@/components/generics/icons/IconJoinUs.vue';
import JoinUsLink from '@/components/generics/links/JoinUsLink.vue';
import forum from '@/js/apis/forum';
import { type BackendHealth, getBackendHealth } from '@/js/backend-health';
import { urlWithBackend } from '@/js/backend-selection';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { ADDABLE_TYPES, HELP_ROUTE, useAccountLinks } from '@/js/composables/main-menu';
import config from '@/js/config';
import { isNonProductionBackend } from '@/js/environment-label';
import { toast } from '@/js/toast';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';
import type { useForumNotificationsStore } from '@/stores/forum-notifications';

// the large ad of the documents' views on wide screens, decided by App.vue, which leaves its room under the navigation
defineProps<{ largeAd?: boolean }>();

const route = useRoute();
const router = useRouter();
const { $gettext, $user, $documentUtils } = useGlobalProperties();

// the API refused the session (see the user store): tell the user why they are signed out
watch(
  () => $user.sessionEnded,
  (reason) => {
    if (!reason) {
      return;
    }
    toast({
      message:
        reason === 'blocked'
          ? $gettext('Your account is blocked: you have been signed out.')
          : $gettext('Your session has ended: please sign in again.'),
      type: 'is-warning',
      position: 'center',
    });
  }
);

const forumUrl = config.urls.forum;

// the unread notifications of the user on the forum, while signed in. Loaded on the first sign in: visitors don't need it
const forumNotifications = shallowRef<ReturnType<typeof useForumNotificationsStore> | null>(null);
const followedForumUser = () => ($user.isLogged ? $user.forumUsername : null);
watch(
  followedForumUser,
  async (forumUsername) => {
    if (!forumUsername) {
      forumNotifications.value?.stop();
      return;
    }
    if (!forumNotifications.value) {
      const { useForumNotificationsStore } = await import('@/stores/forum-notifications');
      forumNotifications.value = useForumNotificationsStore();
      // signed out or changed while loading: the watcher ran again
      if (followedForumUser() !== forumUsername) {
        return;
      }
    }
    forumNotifications.value.start(forumUsername);
  },
  { immediate: true }
);

// the forum pages listing them, for the counts that are not zero
const forumLinks = computed(() =>
  [
    {
      kind: 'messages',
      count: forumNotifications.value?.unreadHighPriority ?? 0,
      href: `${forumUrl}/u/${$user.forumUsername}/messages`,
      text: $gettext('Forum messages'),
      icon: 'envelope',
    },
    {
      kind: 'notifications',
      count: forumNotifications.value?.unread ?? 0,
      href: `${forumUrl}/u/${$user.forumUsername}/notifications`,
      text: $gettext('Forum notifications'),
      icon: 'bell',
    },
  ].filter((link) => link.count > 0)
);

function badgeText(count: number) {
  return count > 9 ? '9+' : String(count);
}
const siteConfiguration = config;

const searchInputContainer = useTemplateRef<HTMLDivElement>('searchInputContainer');
const searchInput = useTemplateRef<{ focus(): void }>('searchInput');
const addDocumentMenu = useTemplateRef<{ isActive: boolean }>('addDocumentMenu');
const userMenu = useTemplateRef<{ isActive: boolean }>('userMenu');
const settingsMenu = useTemplateRef<{ isActive: boolean }>('settingsMenu');

const hideSearchInput = ref(true); // only on small screen

const userMenuLinks = useAccountLinks();

function go(document: C2cDocument) {
  router.push({
    name: $documentUtils.getDocumentType(document.type),
    params: { id: document.document_id },
  });
}

// the API version of each backend of the drop-down, fetched when it opens (see backend-health.ts)
const backendsHealth = reactive<Record<string, BackendHealth>>({});

function loadBackendsHealth() {
  for (const { name, api } of Object.values(siteConfiguration.urlsConfigurations)) {
    getBackendHealth(api).then((health) => {
      backendsHealth[name] = health;
    });
  }
}

function backendHealthText(health: BackendHealth) {
  if (health.ok) {
    return health.label;
  }
  switch (health.error) {
    case 'http':
      // the status code is the same in every language
      return `HTTP ${health.status}`;
    case 'timeout':
      return $gettext('timeout');
    case 'unreachable':
      return $gettext('unreachable');
    default:
      return $gettext('invalid response');
  }
}

function backendHealthTitle(health: BackendHealth) {
  return health.ok ? health.commitDate : undefined;
}

function setUrlsConfiguration(name: string) {
  // reloads the page on the other backend, for this tab only
  window.location.assign(urlWithBackend(window.location.href, name));
}

function onClick(event: MouseEvent) {
  if (!searchInputContainer.value!.contains(event.target as Node)) {
    hideSearchInput.value = true;
  }
}

function showSearchInput() {
  hideSearchInput.value = false;

  // after DOM update, input will be visible, and focusable
  nextTick(() => {
    searchInput.value!.focus();
  });
}

function signout() {
  if (!route.meta.requiresAuth) {
    $user.signout();
    return;
  }

  // leave the page first: its leave guard (e.g. unsaved edits) may cancel the
  // navigation, in which case the user stays logged in on the current page.
  // vue-router resolves push() with the failure (it rejects only on errors)
  router.push({ name: 'home' }).then((failure) => {
    if (!isNavigationFailure(failure)) {
      $user.signout();
    }
  });
}

window.addEventListener('click', onClick);

onBeforeUnmount(() => {
  window.removeEventListener('click', onClick);
  forumNotifications.value?.stop();
});
</script>

<style scoped>
@import '@/assets/css/media.css';

nav {
  max-width: 100vw;
  height: var(--c2c-navbar-height);
  background-color: var(--c2c-white);
  box-shadow: 0 2px 0 var(--c2c-color-base-c2c);
  display: flex;
}

.navigation-end {
  justify-content: flex-end;
  margin-left: auto;
  display: flex;
}

.navigation-item {
  display: flex;
  align-items: center;
  line-height: 1.5;
}

/* "Join us": like the green add button next to it, no grey border and darker on hover;
   the padding is on the link (below), so that the whole button can be clicked */
.c2c-color {
  background-color: var(--c2c-color-base-c2c);
  border-color: transparent;
  padding: 0;

  &:hover {
    background-color: #e6791f;
    border-color: transparent;
  }
}

/* the API version of each backend, after its name */
.backend-menu .dropdown-item {
  display: flex;
  align-items: baseline;
  gap: 0.75rem;
  white-space: nowrap;
}

.backend-version {
  font-size: 0.7em;
  font-family: monospace;
  margin-left: auto;
}

/* the avatar as close to the left border as to the top and bottom ones (3px) */
.user-menu-button {
  padding-left: 3px;
}

/* the forum's badges: its colors (tertiary, success), white text, rounded */

.forum-avatar {
  position: relative;
  display: inline-flex;

  /* rounded square like the forum's avatars and the buttons around it */
  img {
    border-radius: 4px;
  }

  /* room for the right badge before the name */
  &.has-notifications {
    margin-right: 9px;
  }

  /* room for the left badge within the button */
  &.has-messages {
    margin-left: 6px;
  }
}

/* like Discourse's .badge-notification: one line of text, same padding above and below */
.forum-badge {
  display: inline-block;
  box-sizing: content-box;
  min-width: 8px;
  padding: 2px 3px;
  border-radius: 8px;
  font-size: 10px;
  font-weight: bold;
  line-height: 10px;
  text-align: center;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  color: #fff;
  background-color: #337ab7;

  /* where the digits sit in the line box depends on the font (Segoe UI, San Francisco, Roboto...):
     trimmed to the digits' height (cap height to baseline), the same padding above and below centers them */
  @supports (text-box: trim-both cap alphabetic) {
    padding: 3.5px 3px;
    text-box: trim-both cap alphabetic;
  }

  &.is-messages {
    background-color: #090;
  }

  /* on the top corners of the avatar, within the button's border: there are only 3px above the avatar */
  &.is-on-avatar {
    position: absolute;
    top: -2px;
    right: -9px;
    border: 1px solid var(--c2c-white);

    &.is-messages {
      right: auto;
      left: -9px;
    }
  }
}

.forum-link .forum-badge {
  margin-left: 0.5em;
  vertical-align: middle;
}

.with-ad {
  height: var(--c2c-navbarad-height);
  margin-left: var(--c2c-sidemenu-width);

  /* the room the ad leaves (none when it has none, DfmAdLarge.vue), not the width of the buttons: the container of the
     queries below */
  .navigation-end {
    flex: 1 1 0;
    min-width: 0;
    container: navigation-buttons / inline-size;
    margin-right: 1rem;
    flex-wrap: wrap-reverse;
    align-content: center;
  }

  .navigation-item {
    padding: 0.25rem 0.25rem;
  }
}

/* under the desktop width (a tablet, a phone on its side): the buttons closer together */
@media screen and (--c2c-touch) {
  .navigation-item {
    padding: 0.5rem 0.2rem;
  }

  .navigation-end {
    margin-right: 5px;
  }
}

@media screen and (--c2c-max-tablet) {
  .navigation-item {
    padding: 0.5rem 0.1rem;
  }
}

/* on mobile, the search input shown takes the room left by the buttons */
@media screen and (--c2c-mobile) {
  .navigation-end.is-search-shown {
    flex-grow: 1;
  }

  .is-search-shown .search-input-container {
    flex-grow: 1;
    display: flex;

    .search-input {
      flex-grow: 1;
      width: auto;
    }
  }
}

@media screen and (--c2c-min-desktop) {
  .navigation-item {
    padding: 0.5rem 0.75rem;
  }

  .navigation-end {
    margin-right: 1rem;
  }
}

.search-input {
  width: 160px;
}

/* on wide screens, a wider search input, wider still under the pointer */
@media screen and (--c2c-min-widescreen) {
  .search-input {
    width: 250px;
    margin-right: 50px;
    transition:
      width 0.5s ease,
      margin-right 0.5s ease;
  }

  .search-input:hover {
    width: 300px;
    margin-right: 0;
  }
}

/* Beside the large ad, the buttons wrap on two lines when they need: the search input and help under the others. Where
   their labels would wrap them on three lines, higher than the bar (a window just wide enough for the large ad, the
   side menu pinned, a long user name or translation), only their icons are left: the labels stay for screen readers,
   and as titles under the pointer. The icons by default, the labels in the container query: browsers without
   container queries (iOS 15) keep the layout that fits (media.css). After the search input of the wide screens, and above it (nav). */
nav.with-ad {
  .navigation-label {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .search-input,
  .search-input:hover {
    width: 170px;
    margin-right: 0;
  }
}

@container navigation-buttons (min-width: 32rem) {
  nav.with-ad {
    .navigation-label {
      position: static;
      width: auto;
      height: auto;
      overflow: visible;
      clip-path: none;
    }

    /* the wider search input of the wide screens, wider still under the pointer (above) */
    .search-input {
      width: 250px;
      margin-right: 50px;
    }

    .search-input:hover {
      width: 300px;
      margin-right: 0;
    }
  }
}

/* the dark theme of the app (src/stores/app-settings.ts, App.vue): a dark bar (the yellow one of the test servers stays) */
html[data-theme='dark'] nav:not(.has-background-warning) {
  background-color: var(--app-dark-field);
}
</style>

<style>
@import '@/assets/css/media.css';

.c2c-color > a {
  /* Bulma's button padding */
  padding: calc(0.375em - 1px) 0.75em;
  color: var(--c2c-color-text);
}

@media screen and (--c2c-max-tablet) {
  .add-button .dropdown-content {
    position: fixed;
    right: 0;
    max-width: 100%;
  }
}
</style>
