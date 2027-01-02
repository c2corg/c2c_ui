<template>
  <div
    id="app"
    :class="{
      'nav-dfm': largeTopAd,
      'home-topoguide': homePage,
      'no-top-ad': !topAd,
      'is-menu-pinned': sideMenuPinned || sideMenuKeptOpen,
    }"
  >
    <environment-banner />
    <side-menu :kept-open="sideMenuKeptOpen" class="side-menu no-print" />
    <navigation class="navigation no-print" :large-ad="largeTopAd" />
    <!-- the room under the navigation is left by #app, not by the ad nor by this wrapper: ad blockers hide the elements
         named as ads (.ad, .ad-slot...), and DuckDuckGo their empty parents too, which then put the top of the page
         under the navigation -->
    <div v-if="topAd && !largeTopAd" class="top-ad-band">
      <dfm-ad-small />
    </div>
    <image-viewer v-if="imageViewerRequested" />
    <link-preview v-if="linkPreviewRequested" />
    <helper-window />
    <alert-window />

    <!-- the phone layout of the app (under PHONE_BREAKPOINT): a top bar and a bottom tab bar instead of the side menu and the navigation -->
    <mobile-top-bar v-if="appSettings.isMobileShell" />
    <mobile-menu v-if="appSettings.isMobileShell" />

    <!-- keep router view in last -->
    <div class="page-content is-block-print">
      <site-notice class="no-print site-notice" />
      <!-- without a network: what still opens. Not over the ski game, reached from there -->
      <div
        v-if="!offline.online && !offlineBannerClosed && route.name !== 'schuss'"
        class="offline-banner no-print"
        role="status"
      >
        <router-link :to="{ name: 'offline' }">
          <fa-icon icon="plug" />&nbsp;{{ $gettext('Offline: open Favourites') }}
        </router-link>
        <button
          type="button"
          class="delete is-small"
          :aria-label="$gettext('Close')"
          @click="offlineBannerClosed = true"
        />
      </div>
      <router-view class="router-view" />
    </div>
    <gdpr-banner></gdpr-banner>
    <device-favourites-prompt />
    <template v-if="appSettings.isMobileShell">
      <bottom-nav />
      <onboarding-tour />
      <!-- the browser has its own; the installed app has none -->
      <pull-to-refresh v-if="standalone" />
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';

import AlertWindow from './components/alert-window/AlertWindow.vue';
import BottomNav from './components/app/BottomNav.vue';
import DeviceFavouritesPrompt from './components/app/DeviceFavouritesPrompt.vue';
import MobileMenu from './components/app/MobileMenu.vue';
import MobileTopBar from './components/app/MobileTopBar.vue';
import OnboardingTour from './components/app/OnboardingTour.vue';
import PullToRefresh from './components/app/PullToRefresh.vue';
import GdprBanner from './components/gdpr/GdprBanner.vue';
import EnvironmentBanner from './components/generics/EnvironmentBanner.vue';
import HelperWindow from './components/helper/HelperWindow.vue';
import DfmAdSmall from './views/DfmAdSmall.vue';
import Navigation from './views/Navigation.vue';
import SideMenu from './views/SideMenu.vue';
import SiteNotice from './views/SiteNotice.vue';

import { useGlobalProperties } from '@/js/composables/global-properties';
import { useHasTopAd, useIsHomePage } from '@/js/composables/home-page';
import { useSideMenuCanPin, useSideMenuPinned } from '@/js/composables/side-menu';
import { linkPreviewRequested } from '@/js/link-preview-loader';
import { imageViewerRequested } from '@/js/vue-plugins/image-viewer';
import { isStandalone } from '@/pwa/install';
import { remind, shouldRemind } from '@/pwa/offline-reminder';
import { keepSchussOffline } from '@/pwa/schuss-offline';
import { useAppSettingsStore } from '@/stores/app-settings';
import { useFavouritesStore } from '@/stores/favourites';
import { useOfflineStore } from '@/stores/offline';
import { useSyncedPreferencesStore } from '@/stores/synced-preferences';

// loaded with the first image shown, with Swiper (#4877)
const ImageViewer = defineAsyncComponent(() => import('./components/image-viewer/ImageViewer.vue'));
// loaded with the first link hovered
const LinkPreview = defineAsyncComponent(() => import('./components/link-preview/LinkPreview.vue'));

defineOptions({ name: 'App' });

const homePage = useIsHomePage();
const topAd = useHasTopAd();
const { $gettext, $ngettext, $router, $screen } = useGlobalProperties();
// in the navigation on wide screens (Navigation.vue), under it otherwise
const largeTopAd = computed(() => topAd.value && $screen.isWidescreen);
const sideMenuPinned = useSideMenuPinned();
const sideMenuCanPin = useSideMenuCanPin();
// the welcome page shows the menu open, without its pin, where the screen is wide enough
const sideMenuKeptOpen = computed(() => sideMenuCanPin.value && homePage.value);

const appSettings = useAppSettingsStore();
const standalone = isStandalone();

const route = useRoute();
const offline = useOfflineStore();
// started at once: a logged in user's favourites of the device are sent to the account, the changes made without a
// network too
useFavouritesStore();
// started at once too: the preferences of the account are read, and the changes made without a network sent
useSyncedPreferencesStore();
// closed until the network comes back and goes again
const offlineBannerClosed = ref(false);
watch(
  () => offline.online,
  (online) => {
    if (online) {
      offlineBannerClosed.value = false;
    }
  }
);

// phones: the game for the hut (src/pwa/schuss-offline.ts), kept for offline once online. Not on wide screens, where
// it is only at /schuss
let schussKept = false;
watch(
  () => appSettings.isMobileShell && offline.online,
  (online) => {
    if (online && !schussKept) {
      schussKept = true;
      // after the page, not before
      setTimeout(() => void keepSchussOffline().catch(() => (schussKept = false)), 5000);
    }
  },
  { immediate: true }
);

// once a day, online: the offline topos to download again (incomplete, or more than 30 days old), before leaving
void offline.ready.then(() => {
  const count = offline.toRemind.length;
  if (shouldRemind(count, offline.online)) {
    remind(
      $ngettext('%{n} offline topo to check.', '%{n} offline topos to check.', count),
      $gettext('Favourites'),
      () => {
        void $router.push({ name: 'offline', query: { tab: 'offline' } });
      }
    );
  }
});

onMounted(() => {
  document.getElementById('splashscreen')!.style.display = 'none';
});
</script>

<style>
@import '@/assets/css/media.css';

html {
  overflow-x: hidden;
  overflow-y: scroll;
  text-rendering: optimizeLegibility;
  text-size-adjust: 100%;
}

.navigation {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: 25;
}

.side-menu {
  height: 100vh;
  position: fixed;
  top: 0px;
  z-index: 30;
  left: 0;
}

/* pinned open, the side menu takes its room beside the page, as the page's offsets below */
.is-menu-pinned {
  --c2c-sidemenu-width: var(--c2c-sidemenu-open-width);
}

.site-notice {
  position: absolute;
  top: var(--c2c-header-height);
  left: 0; /* of the window, not of the page, moved by the side menu */
  width: 100%;
  z-index: 20;
  box-shadow: 0 5px 10px 0px rgba(10, 10, 10, 0.5);
}

/* an action shown as a link (cookies settings...): a <button>, not an <a> without href, which crawlers report and
   keyboards skip */
.link-button {
  background: none;
  border: 0;
  padding: 0;
  font: inherit;
  color: var(--c2c-link-text);
  cursor: pointer;

  &:hover {
    color: var(--c2c-grey-darker);
  }
}

/* the same for the actions of a dropdown menu (the colours are the ones of .dropdown-item) */
button.dropdown-item {
  background: none;
  border: 0;
  cursor: pointer;
}

.offline-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.5rem 0.75rem;
  background: var(--c2c-yellow);
  color: var(--c2c-black);

  a {
    color: inherit;
    font-weight: 600;
  }
}

/* the page is at least as high as the window (dvh: without the address bar of the phones, when it shows) */
.page-content {
  min-height: 100dvh;
  display: flex;
  flex-flow: column;
}

/* A page as high as the window, whose parts share it (the list and its map, YETI...): .fills-window marks the part
   that takes what the others leave (.fills-window-from-tablet: from the tablet width; under it, the page scrolls).
   The shell is then as high as the window, and each box down to that part is a column that fills its parent: no page
   adds up the heights of the navigation, of its paddings or of its headers */
@media screen {
  #app:has(.fills-window) {
    height: 100dvh;
    display: flex;
    flex-direction: column;

    .page-content {
      flex: 1 1 0;
      min-height: 0;
    }

    .page-content :has(.fills-window) {
      flex: 1 1 0;
      min-height: 0;
      display: flex;
      flex-direction: column;
    }
  }

  .fills-window {
    flex: 1 1 0;
    min-height: 0;
  }
}

@media screen and (--c2c-min-tablet) {
  #app:has(.fills-window-from-tablet) {
    height: 100dvh;
    display: flex;
    flex-direction: column;

    .page-content {
      flex: 1 1 0;
      min-height: 0;
    }

    .page-content :has(.fills-window-from-tablet) {
      flex: 1 1 0;
      min-height: 0;
      display: flex;
      flex-direction: column;
    }
  }

  .fills-window-from-tablet {
    flex: 1 1 0;
    min-height: 0;
  }
}

/* in a window too low for it (a phone held sideways), the page scrolls: the part that fills the window takes its height
   under the navigation instead of what the headers leave, a strip of a few lines */
@media screen and (--c2c-short-window) {
  #app:has(.fills-window) {
    height: auto;

    .page-content,
    .page-content :has(.fills-window) {
      flex: none;
    }
  }

  .fills-window {
    flex: none;
    height: calc(100dvh - var(--c2c-header-height));
  }
}

@media screen and (--c2c-min-tablet) and (--c2c-short-window) {
  #app:has(.fills-window-from-tablet) {
    height: auto;

    .page-content,
    .page-content :has(.fills-window-from-tablet) {
      flex: none;
    }
  }

  .fills-window-from-tablet {
    flex: none;
    height: calc(100dvh - var(--c2c-header-height));
  }
}

/* without the ad under the navigation, the page leaves the room of the navigation; with it, #app does (below) */
.no-top-ad .page-content,
.nav-dfm .page-content {
  padding-top: var(--c2c-header-height);
}

@media screen {
  #app:not(.no-top-ad, .nav-dfm) {
    padding-top: var(--c2c-header-height);
  }
}

.home-topoguide {
  .ams-ad {
    margin-left: auto !important;
    padding-top: 0px !important;
  }
}

/* the large ad in the navigation (Navigation.vue): what is under it starts lower */
.nav-dfm {
  --c2c-header-height: var(--c2c-navbarad-height);
}

/* The navigation of the site follows html[data-shell] (src/stores/app-settings.ts), set from PHONE_BREAKPOINT: from it,
   the side menu is shown and the page leaves room for it (its rail, or all of it when pinned); under it, the phone layout
   hides them (below) */
@media screen {
  html[data-shell='desktop'] {
    .page-content,
    .top-ad-band {
      margin-left: var(--c2c-sidemenu-width);
    }

    .site-notice {
      padding-left: var(--c2c-sidemenu-width);
    }
  }

  /* on a phone, above the page and not over it: it hid its title and the pages of the lists */
  html[data-shell='mobile'] .site-notice {
    position: relative;
    top: 0;
    box-shadow: none;
  }
}

/* the narrow content of the phones (a width, not the navigation) */
@media screen and (--c2c-max-tablet) {
  .section {
    padding: 0.75rem !important;
  }

  .box:not(:last-child),
  .feed-card {
    margin-bottom: 0.75rem !important;
  }
}

.router-view {
  flex-grow: 1;
}

/* The phone layout of the app (data-shell, src/stores/app-settings.ts): fixed bars above and below the page, which
   take the offsets the navigation of the website took, with the side menu hidden. The page scrolls as the website's */
:root {
  --app-top-bar-height: calc(52px + env(safe-area-inset-top));
  /* 66 px: a lower bar kept the beta testers tapping Safari's address bar instead of the tabs */
  --app-bottom-bar-height: calc(66px + var(--c2c-safe-area-bottom));

  /* the colors of the app the design tokens (tokens.css) have no token for, prefixed --app- to stay out of their list:
     the roles of the components of the app (a surface, the bars, a border...), which the dark theme redefines below,
     and the shades of the dark theme */
  --app-surface: var(--c2c-white);
  --app-bar: var(--c2c-white);
  --app-border: rgba(0, 0, 0, 0.12);
  --app-hover: rgba(0, 0, 0, 0.05);
  --app-text-muted: #6b6b6b;
  /* the box of a checkbox or a radio, its border, and the off track of a switch (with its border) */
  --app-field-background: var(--c2c-white);
  --app-control-border: var(--c2c-grey-lighter);
  --app-switch-off: var(--c2c-grey-light);
  --app-switch-off-border: transparent;
  /* the shell of the site (navigation, side menu, mobile menu and its entries) and the hover of its entries */
  --app-nav-background: var(--c2c-white);
  --app-nav-hover: var(--c2c-light);
  /* the series of the weather charts: the snow depth, and the temperature above 0 °C (below it, the text colour) */
  --app-chart-snow: #2a6fb0;
  --app-chart-warm: #c2620a;
  /* the fill of the buttons of the Yeti map controls, under white text: the same dark grey on both themes (--c2c-grey-dark
     is the light text of the dark theme) */
  --app-map-button: hsl(0, 0%, 29%);
  --app-accent-background: #fff5e6;
  /* the background of the previews (edited document, text of a section), light yellow */
  --app-preview-background: #ffffe0;
  /* the words a text highlights (<mark>: the names of the suggested links), and their text: the browser's highlight */
  --app-highlight: Mark;
  --app-highlight-text: MarkText;
  /* the months of the period of a sensitive area, their text, and the text of the other months */
  --app-period: var(--c2c-yellow);
  --app-period-text: var(--c2c-black);
  --app-period-off-text: var(--c2c-text);
  --app-dark-background: #1a1a1a;
  --app-dark-field: #1f1f1f;
  --app-dark-surface-sunken: #232323;
  --app-dark-surface: #2a2a2a;
  --app-dark-surface-hover: #353535;
  --app-dark-surface-raised: #3a3a3a;
  --app-dark-text: #e5e5e5;
  --app-dark-text-strong: #f0f0f0;
  --app-dark-text-muted: #9a9a9a;
  --app-dark-border: rgba(255, 255, 255, 0.15);
  --app-dark-border-light: rgba(255, 255, 255, 0.08);
  --app-dark-accent-background: #3a2f1a;
}

/* the text size of the app settings, in both layouts: Bulma's base is 14px */
html[data-text-size='small'] {
  font-size: 12px;
}
html[data-text-size='large'] {
  font-size: 18px;
}

html[data-shell='mobile'] {
  /* their offsets (listing header, pinned map) follow our top bar, whose height does not follow the text size */
  --c2c-navbar-height: var(--app-top-bar-height);
  --c2c-bottom-bar-height: var(--app-bottom-bar-height);

  .side-menu,
  .navigation {
    display: none !important;
  }

  .page-content {
    padding-bottom: var(--c2c-bottom-bar-height);
  }

  /* the wide tables of the website (recent changes, associations history) scroll in their place, not the page */
  .section table {
    display: block;
    max-width: 100%;
    overflow-x: auto;
  }
}

/* The dark theme of the app (app settings, src/stores/app-settings.ts), in both layouts: the surfaces of Bulma and of the
   website turn dark, the orange and blue accents stay. The components of the app have their own dark rules.
   html[data-theme='dark'] out-specifies the scoped rules (.class[data-v-xxx]) of the components.
   On screen only, as every dark rule of the site: browsers print the text colors but not the backgrounds, so the paper
   gets the light theme */
@media screen {
  html[data-theme='dark'] {
    /* The dark theme redefines the design tokens (tokens.css, c2corg/c2c_ui#4907): what uses them turns dark by itself,
       Bulma's CSS and the components alike. --c2c-white stays white: it is the background of the surfaces (cards, boxes,
       inputs...) but also the text on the colored ones (buttons of the maps, Yeti, Itinévert...), which must stay white.
       The white surfaces get their dark background below. */
    --c2c-body-background-color: var(--app-dark-background);
    --c2c-link-text: var(--c2c-blue-on-dark);
    --c2c-primary-text: var(--c2c-blue-on-dark);
    --c2c-primary-text-hover: var(--c2c-blue-on-dark-hover);
    --c2c-visited-text: var(--c2c-visited-text-on-dark);
    --c2c-visited-link-text: var(--c2c-visited-link-text-on-dark);
    --c2c-text: var(--app-dark-text);
    --c2c-color-text: var(--app-dark-text);
    --c2c-grey-darker: var(--app-dark-text-strong);
    --c2c-grey-dark: #c5c5c5;
    --c2c-white-ter: var(--app-dark-surface-hover);
    --c2c-grey-lightest: var(--app-dark-border-light);
    --c2c-grey-lighter: var(--app-dark-border);
    --c2c-hover-background: var(--app-dark-surface-hover);
    --c2c-hover-background-external: #2b3846;
    --c2c-input-placeholder-color: #7a7a7a;
    --c2c-primary-light: #1e3a5f;
    --c2c-card-border: 1px solid var(--app-dark-border-light);
    /* and the roles of the components of the app */
    --c2c-floating-shadow: 0 2px 16px rgba(0, 0, 0, 0.6);
    --c2c-tooltip-shadow: 0 1px 4px rgba(0, 0, 0, 0.6);
    --app-surface: var(--app-dark-surface);
    --app-bar: var(--app-dark-surface-sunken);
    --app-border: rgba(255, 255, 255, 0.12);
    --app-hover: rgba(255, 255, 255, 0.06);
    --app-text-muted: var(--app-dark-text-muted);
    --app-accent-background: var(--app-dark-accent-background);
    --app-preview-background: var(--app-dark-accent-background);
    --app-field-background: var(--app-dark-field);
    --app-control-border: var(--c2c-grey);
    --app-switch-off: var(--app-dark-surface-raised);
    --app-switch-off-border: var(--c2c-grey);
    --app-nav-background: var(--app-dark-field);
    --app-nav-hover: var(--app-dark-surface);
    --app-chart-snow: #3987e5;
    --app-chart-warm: #d97a1a;
    --app-highlight: #5a4a1f;
    --app-highlight-text: #f5e8c8;
    /* a muted amber: the yellow glares on a dark surface */
    --app-period: var(--app-highlight);
    --app-period-text: var(--app-highlight-text);
    --app-period-off-text: var(--app-text-muted);

    /* the orange buttons of the site (c2c-color, "Join" in the navigation): their text stays dark, as on the light theme */
    .button.c2c-color,
    .button.c2c-color a {
      color: hsl(0, 0%, 21%);
    }

    /* the attribution and the scale line sit on the map, which stays light: their text stays dark */
    .ol-attribution ul,
    .ol-scale-line {
      --ol-foreground-color: hsl(0, 0%, 21%);
    }

    /* index.html colors the body inline, for the first paint before the styles */
    body {
      background-color: var(--app-dark-background) !important;
    }
    body,
    .page-content {
      background: var(--app-dark-background);
      color: var(--app-dark-text-strong);
    }

    /* cards: the rows of the cards hardcode Bulma's $text color, which disappears on a dark card */
    .card {
      background: var(--app-dark-surface);
      color: var(--app-dark-text-strong);
      border-color: var(--app-dark-border-light);
    }
    /* the pressed state of a card is near white on the website */
    .card:hover,
    .card:focus,
    .card:active,
    .card.is-highlighted {
      background: var(--app-dark-surface-hover);
      color: var(--app-dark-text-strong);
    }
    /* the links to other sites (.external-link, "Go to website" of the activity trackers) stay links: blue */
    /* not the stacks of icons (delete and rotate buttons of a card): they have their own color, to keep it */
    .card div:not(:where(.fa-layers)),
    .card p,
    .card span,
    .card
      a:not(.button):not(.tag):not(.external-link):not(.has-text-primary):not(.has-text-info):not(.has-text-link):not(
        .has-text-success
      ):not(.has-text-warning):not(.has-text-danger) {
      color: var(--app-dark-text-strong);
    }
    .card .has-text-grey,
    .card .has-text-grey-light,
    .card .has-text-grey-dark {
      color: #c5c5c5 !important;
    }
    .card-content,
    .card-header,
    .card-footer {
      background: transparent;
    }
    .card-footer {
      border-top-color: var(--app-dark-border-light);
    }
    .card-footer-item {
      border-right-color: var(--app-dark-border-light);
    }

    .box {
      background: var(--app-dark-surface);
      color: var(--app-dark-text);
      box-shadow:
        0 1px 2px rgba(0, 0, 0, 0.4),
        0 0 0 1px rgba(255, 255, 255, 0.06);
    }

    /* text and background helpers of Bulma, a few stops lighter so the dim labels read on dark cards */
    .has-text-grey-darker,
    .has-text-grey-dark,
    .has-text-dark,
    .has-text-black {
      color: var(--app-dark-text-strong) !important;
    }
    .has-text-grey {
      color: #c5c5c5 !important;
    }
    .has-text-grey-light {
      color: #a0a0a0 !important;
    }
    .has-text-info,
    .has-text-link {
      color: var(--c2c-blue-on-dark);
    }
    .has-background-light,
    .has-background-white {
      background-color: var(--app-dark-surface) !important;
    }

    /* the plain and light tags: --c2c-light, their light palette, is not a token the dark theme changes. Not the badges
       of the sources (SourceBadge.vue): they keep their colors on both themes */
    .tag:not(.is-primary):not(.is-info):not(.is-success):not(.is-warning):not(.is-danger):not(.source-badge) {
      background: var(--app-dark-surface-raised);
      color: var(--app-dark-text);
    }

    .notification.is-info {
      background: #1e3a5f;
      color: #d8e6f5;
    }
    .notification.is-warning {
      background: #5a4a1f;
      color: #f5e8c8;
    }
    .notification.is-danger {
      background: #5a2222;
      color: #f5d6d6;
    }

    .subtitle {
      color: var(--c2c-grey-light);
    }

    .has-text-normal,
    .card-icon {
      color: var(--app-dark-text);
    }

    /* the boxes of the home page (DashboardXxx, ForumWidget, UsefulLinks) force $color-text on their links, and stripe
       their rows light */
    .home-topoguide .box {
      h4 > a,
      h6 > a,
      li > a,
      .outing-date-header > a,
      .forum-row {
        color: var(--app-dark-text) !important;
      }
      .dashboard-list > a:nth-child(2n + 1) {
        background: #303030;
        --link-backdrop: #303030;
      }
    }

    /* the tabs of Favourites, and the light tags of Bulma */
    .tabs.is-boxed li.is-active a {
      background-color: var(--app-dark-surface);
      border-color: var(--app-dark-border);
      border-bottom-color: transparent;
      color: var(--app-dark-text-strong);
    }
    .tag.is-success.is-light {
      background-color: #1f3d26;
      color: #a6e3b0;
    }
    /* the colors of the notifications of the same kind */
    .tag.is-info.is-light {
      background-color: #1e3a5f;
      color: #d8e6f5;
    }
    .tag.is-warning.is-light {
      background-color: #5a4a1f;
      color: #f5e8c8;
    }

    /* the striped tables (history of a document), and the icon of a field being typed in ($grey-dark) */
    .table.is-striped tbody tr:not(.is-selected):nth-child(even) {
      background-color: #303030;
    }
    .table a:not(.button):not(.tag) {
      color: var(--c2c-blue-on-dark);
    }
    .control.has-icons-left,
    .control.has-icons-right {
      .input:focus ~ .icon,
      .select:focus ~ .icon {
        color: var(--app-dark-text);
      }
    }

    .input,
    .textarea,
    .select select {
      background: var(--app-dark-field);
      &:focus {
        border-color: var(--c2c-color-base-c2c);
        box-shadow: 0 0 0 0.125em rgba(255, 153, 51, 0.25);
      }
    }
    .help {
      color: var(--app-dark-text-muted);
    }

    /* only the plain buttons need a dark surface: the colored ones stand out on any background */
    .button:not(.is-primary):not(.is-info):not(.is-success):not(.is-warning):not(.is-danger):not(.is-link):not(
        .c2c-color
      ) {
      background: var(--app-dark-surface);
      color: var(--app-dark-text);
      border-color: var(--app-dark-border);
      &:hover,
      &:focus {
        background: var(--app-dark-surface-hover);
        color: var(--c2c-white);
        border-color: rgba(255, 255, 255, 0.25);
      }
    }
    .button.is-text {
      background: transparent;
      &:hover,
      &:focus {
        background: rgba(255, 255, 255, 0.06);
      }
    }

    .dropdown-content {
      background: var(--app-dark-surface);
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.5);
    }
    .dropdown-item {
      color: var(--app-dark-text);
      &:hover,
      &.is-active {
        background: var(--app-dark-surface-raised);
        color: var(--c2c-white);
      }
    }

    .modal-card-head,
    .modal-card-foot {
      background: var(--app-dark-surface-sunken);
      border-color: var(--app-dark-border-light);
    }
    .modal-card-body {
      background: var(--app-dark-surface);
      color: var(--app-dark-text);
    }
    .modal-background {
      background-color: rgba(0, 0, 0, 0.7);
    }

    .tabs a {
      color: var(--c2c-grey-light);
      border-bottom-color: var(--app-dark-border);
    }
    .tabs li.is-active a {
      color: var(--c2c-color-base-c2c);
      border-bottom-color: var(--c2c-color-base-c2c);
    }

    table,
    .table {
      background: transparent;
      color: var(--app-dark-text);
    }
    .table th {
      background: var(--app-dark-surface-sunken);
      color: var(--app-dark-text-strong);
      border-color: var(--app-dark-border-light);
    }
    .table td {
      border-color: rgba(255, 255, 255, 0.06);
    }

    /* the list view of the documents (ag-grid), whose stylesheet has a fixed light palette */
    .ag-theme-balham {
      --ag-background-color: var(--app-dark-surface);
      --ag-header-background-color: var(--app-dark-surface-sunken);
      --ag-odd-row-background-color: var(--app-dark-surface);
      --ag-foreground-color: var(--app-dark-text);
      --ag-header-foreground-color: var(--app-dark-text-strong);
      --ag-border-color: var(--app-dark-border-light);
      --ag-row-hover-color: rgba(255, 255, 255, 0.05);
      --ag-secondary-foreground-color: var(--c2c-grey-light);
    }

    /* the text of the documents, and its embedded figures (#fafafa blocks on the website) */
    .markdown-content {
      color: var(--app-dark-text);
      code,
      pre {
        background: var(--app-dark-background);
      }
      code {
        color: #ffd17a;
      }
      blockquote {
        border-left-color: rgba(255, 255, 255, 0.2);
        color: var(--c2c-grey-light);
      }
      figure[c2c\:role='embedded-figure'] {
        background: var(--app-dark-surface);
        border: 1px solid rgba(255, 255, 255, 0.1);
      }
      figure,
      figcaption {
        color: #d5d5d5;
      }
    }
    .content,
    .content p,
    .content li,
    .content blockquote {
      color: var(--app-dark-text);
    }
  }
}

@media print {
  /* print styles go here */
  .page-content {
    padding-top: 0;
  }

  html {
    font-size: 12px !important;
    /* the paper is light: the store sets the color scheme of the theme inline (src/stores/app-settings.ts) */
    color-scheme: light !important;
  }
}
</style>
