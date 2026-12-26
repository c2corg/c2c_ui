<template>
  <div class="section">
    <html-header :title="$gettext('Camptocamp.org')" />
    <div class="columns">
      <div class="column is-12-mobile" :class="feed ? 'is-7-tablet is-9-widescreen' : 'is-7 is-8-widescreen'">
        <!-- Association and website introduction -->
        <div class="box intro">
          <div class="feed-title has-cursor-pointer">
            <span class="title is-4" :class="{ 'is-marginless': !visible }" v-translate>
              Welcome to Camptocamp, the mountain sports community!
            </span>
            <fa-icon
              class="is-size-6 no-print accordion-icon mt-2"
              icon="angle-down"
              :rotation="visible ? 180 : undefined"
              @click="toggleProperty('visible')"
            />
          </div>
          <home-banner v-show="visible" />
        </div>
        <board-announcement-widget v-if="$screen.isMobile" />
        <dfm-ad-small v-if="$screen.isMobile" />
        <!-- Switchs -->
        <div class="field">
          <span>
            <input id="c2c-mode" class="toggleCheckbox" type="checkbox" v-model="feed" />
            <label class="toggleContainer" for="c2c_mode">
              <span :class="{ 'is-active': !feed }" @click="toggleProperty('feed')" v-translate>Dashboard</span>
              <span :class="{ 'is-active': feed }" @click="toggleProperty('feed')" v-translate>Activity feed</span>
            </label>
          </span>
          <span class="preference-switch">
            <span v-if="$user.isLogged">
              <input
                id="c2c-personal-feed"
                :class="{ 'switch is-rtl is-rounded': !$screen.isMobile }"
                type="checkbox"
                v-model="isPersonal"
                @click="toggleProperty('isPersonal')"
              />
              <label
                for="c2c-personal-feed"
                :title="isPersonal ? $gettext('Personal feed on') : $gettext('Personal feed off')"
              >
                <span v-translate>Load my preferences</span>
              </label>
            </span>
            <router-link
              :to="{ name: 'settings', hash: '#account' }"
              class="has-text-normal"
              :title="$gettext('My preferences')"
            >
              <fa-icon icon="gears" />
            </router-link>
          </span>
        </div>
        <!-- Feed/Dashboard -->
        <div class="feed-view" v-if="feed">
          <feed-widget :type="isPersonal && $user.isLogged ? 'personal' : 'default'" hide-empty-documents />
          <!-- the feed goes on as the page is scrolled -->
          <scroll-top-button />
        </div>
        <div v-if="!feed">
          <dashboard-images-gallery v-if="!$screen.isMobile" />
          <dashboard-outings-list :is-personal="isPersonal" />
          <dashboard-images-gallery v-if="$screen.isMobile" />
          <dashboard-routes-list />
          <dashboard-articles-list v-if="$screen.isMobile" />
          <useful-links v-if="$screen.isMobile" />
          <forum-widget :message-count="20" v-if="$screen.isMobile" />
        </div>
      </div>
      <div
        v-if="!$screen.isMobile"
        class="column"
        :class="feed ? 'is-5-tablet is-3-widescreen' : 'is-5 is-4-widescreen'"
      >
        <board-announcement-widget />
        <dfm-ad-small />
        <useful-links />
        <forum-widget :message-count="20" />
        <dashboard-articles-list v-if="!feed" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';

import DfmAdSmall from '../DfmAdSmall.vue';

import HomeBanner from './HomeBanner.vue';
import BoardAnnouncementWidget from './utils/BoardAnnoucementWidget.vue';
import DashboardArticlesList from './utils/DashboardArticlesList.vue';
import DashboardImagesGallery from './utils/DashboardImagesGallery.vue';
import DashboardOutingsList from './utils/DashboardOutingsList.vue';
import DashboardRoutesList from './utils/DashboardRoutesList.vue';
import ForumWidget from './utils/ForumWidget.vue';
import UsefulLinks from './utils/UsefulLinks.vue';

import FeedWidget from '@/components/feed-widget/FeedWidget.vue';
import ScrollTopButton from '@/components/generics/ScrollTopButton.vue';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { getPreferences } from '@/js/vue-plugins/local-storage';
import { useAppSettingsStore } from '@/stores/app-settings';
import { useSyncedPreferencesStore } from '@/stores/synced-preferences';

// stored under the component name, as before: existing preferences are kept. The personal feed is the user's choice,
// on all their devices (src/stores/synced-preferences.ts)
const preferences = getPreferences('HomeView');
const syncedPreferences = useSyncedPreferencesStore();

const { $user } = useGlobalProperties();
const appSettings = useAppSettingsStore();

// the toggles of the page, stored when changed (the banner is shown to the visitors, hidden to the users)
const toggles = {
  isPersonal: computed<boolean>({
    get: () => syncedPreferences.get<boolean>('home.personal_feed') ?? false,
    set: (value) => syncedPreferences.set('home.personal_feed', value),
  }),
  // in the phone layout of the app, the activity feed: what its Recent tab promises
  feed: ref<boolean>(preferences.get('feed', appSettings.isMobileShell)),
  visible: ref(!$user.isLogged),
};
const { isPersonal, feed, visible } = toggles;

function toggleProperty(property: keyof typeof toggles) {
  setProperty(property, !toggles[property].value);
}

function setProperty(property: keyof typeof toggles, value: boolean) {
  toggles[property].value = value;
  if (property !== 'isPersonal') {
    preferences.set(`${property}`, value);
  }
}
</script>

<style scoped>
@import '@/assets/css/media.css';

@media screen and (--c2c-max-tablet) {
  .feed-view {
    padding-left: 0;
    padding-right: 0;

    .feed-title {
      padding-left: 0;
      padding-right: 0;
    }
  }

  .field {
    flex-direction: column;
  }

  .preference-switch {
    margin-top: 0.3rem;
    margin-left: 0.3rem;
    display: flex;
  }

  .preference-switch > span {
    display: flex;
    flex-direction: row-reverse;
  }

  .preference-switch > span > * {
    margin-right: 0.3rem;
  }
}

@media screen and (--c2c-min-tablet) {
  .feed-view {
    margin-top: var(--c2c-size-3);
  }

  .field {
    justify-content: space-between;
    align-items: baseline;
  }
}

.feed-title {
  display: flex;

  span:first-child {
    flex-grow: 1;
  }
}

.intro {
  margin-bottom: var(--c2c-size-6);
}

.switch[type='checkbox']:checked + label::before {
  background: var(--c2c-color-base-c2c);
}

.toggleCheckbox {
  display: none;
}

.toggleContainer {
  position: relative;
  border-radius: 20px;
  background: var(--app-surface);
  border: 1px solid var(--c2c-color-base-c2c);
  padding: 5px 2px;
  cursor: pointer;
}

.is-active {
  color: white;
  border-radius: 20px;
  background: var(--c2c-color-base-c2c);
  transition: color 0.3s;
}

.toggleContainer span {
  padding: 3px 10px;
  text-align: center;
  z-index: 100;
}

.field {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
}

/* no gap when the slot gets no ad, going with its room (DfmAdSmall.vue) */
.ad-slot {
  transition: margin-bottom 0.3s ease;

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
}

.ad-slot:not(.is-empty) {
  margin-bottom: var(--c2c-size-7);
}

/* the dark theme of the app (src/stores/app-settings.ts, App.vue): a dark switch */
</style>
