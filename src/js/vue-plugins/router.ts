import {
  createRouter,
  createWebHashHistory,
  createWebHistory,
  type RouteComponent,
  type RouteLocationNormalized,
  type RouteRecordRaw,
} from 'vue-router';

import { DISPLAY_URL_KEYS } from '@/components/map/map-url-keys';
import config from '@/js/config';
import constants, { type DocumentDefinition } from '@/js/constants';
import { documentPathPrefix } from '@/js/document-paths';
import { once } from '@/js/event-bus';
import { forgetReturnUrl, relayTarget } from '@/js/trackers-oauth-relay';
import NotFoundView from '@/views/static-views/NotFoundView.vue';
import { setTrackAside } from '@/views/wiki/edition/utils/prefill-from-query';

// The views are loaded with their first navigation, not in the startup bundle (#4875). NotFoundView stays in it:
// LoadingNotification, a global component, shows it.
const AreaView = () => import('@/views/document/AreaView.vue');
const ArticleView = () => import('@/views/document/ArticleView.vue');
const BookView = () => import('@/views/document/BookView.vue');
const ImageView = () => import('@/views/document/ImageView.vue');
const MapView = () => import('@/views/document/MapView.vue');
const OutingView = () => import('@/views/document/OutingView.vue');
const OutingStatisticsView = () => import('@/views/document/OutingStatisticsView.vue');
const ProfileView = () => import('@/views/document/ProfileView.vue');
const RouteView = () => import('@/views/document/RouteView.vue');
const WaypointView = () => import('@/views/document/WaypointView.vue');
const XreportView = () => import('@/views/document/XreportView.vue');
const DocumentsPrintingView = () => import('@/views/documents/DocumentsPrintingView.vue');
const DocumentsView = () => import('@/views/documents/DocumentsView.vue');
const WaypointsMapView = () => import('@/views/documents/WaypointsMapView.vue');
const HomeView = () => import('@/views/portals/HomeView.vue');
const ItinevertView = () => import('@/views/portals/ItinevertView.vue');
const SophiePictureContestView = () => import('@/views/portals/SophiePictureContestView.vue');
const OutingsStatsView = () => import('@/views/portals/outings-stats/OutingsStatsView.vue');
const LocateImagesView = () => import('@/views/user/LocateImagesView.vue');
const SeracView = () => import('@/views/static-views/SeracView.vue');
const GamesView = () => import('@/views/GamesView.vue');
const SchussView = () => import('@/views/SchussView.vue');
const BardaView = () => import('@/views/BardaView.vue');
const TopoguideView = () => import('@/views/static-views/TopoguideView.vue');
const AccountView = () => import('@/views/user/AccountView.vue');
const FollowingView = () => import('@/views/user/FollowingView.vue');
const ModerationView = () => import('@/views/moderation/ModerationView.vue');
const LoginView = () => import('@/views/user/LoginView.vue');
const TrackersExchangeTokenView = () => import('@/views/user/TrackersExchangeTokenView.vue');
const TrackersView = () => import('@/views/user/TrackersView.vue');
const AreaEditionView = () => import('@/views/wiki/edition/AreaEditionView.vue');
const ArticleEditionView = () => import('@/views/wiki/edition/ArticleEditionView.vue');
const BookEditionView = () => import('@/views/wiki/edition/BookEditionView.vue');
const ImageEditionView = () => import('@/views/wiki/edition/ImageEditionView.vue');
const MapEditionView = () => import('@/views/wiki/edition/MapEditionView.vue');
const OutingEditionView = () => import('@/views/wiki/edition/OutingEditionView.vue');
const ProfileEditionView = () => import('@/views/wiki/edition/ProfileEditionView.vue');
const RouteEditionView = () => import('@/views/wiki/edition/RouteEditionView.vue');
const WaypointEditionView = () => import('@/views/wiki/edition/WaypointEditionView.vue');
const XreportEditionView = () => import('@/views/wiki/edition/XreportEditionView.vue');
const WhatsNewView = () => import(`@/views/wiki/WhatsNewView.vue`);
const HistoryView = () => import(`@/views/wiki/HistoryView.vue`);
const AssociationsHistoryView = () => import(`@/views/wiki/AssociationsHistoryView.vue`);
const DiffView = () => import(`@/views/wiki/DiffView.vue`);
const YetiView = () => import(`@/views/portals/YetiView.vue`);
// the pages of the phone layout (bottom tab bar)
const MeView = () => import('@/views/user/MeView.vue');
const SettingsView = () => import('@/views/user/SettingsView.vue');
const FavouritesView = () => import('@/views/user/FavouritesView.vue');
const DraftsView = () => import('@/views/user/DraftsView.vue');
const AppGuideView = () => import('@/views/static-views/AppGuideView.vue');

const routes: RouteRecordRaw[] = [
  { path: '/', name: 'home', component: HomeView },
  { path: '/topoguide', name: 'topoguide', component: TopoguideView },
  { path: '/itinevert', name: 'itinevert', component: ItinevertView },
  { path: '/map', name: 'waypoints-map', component: WaypointsMapView },
  // the topographic maps were at /maps (links of the API, of other sites)
  { path: '/maps/:rest(.*)*', redirect: (to) => '/papermaps' + to.fullPath.slice('/maps'.length) },
  { path: '/serac', name: 'serac', component: SeracView },
  // small games for the hut, linked from Favourites on phones without a network (src/pwa/games-offline.ts)
  { path: '/games', name: 'games', component: GamesView },
  { path: '/schuss', name: 'schuss', component: SchussView },
  { path: '/barda', name: 'barda', component: BardaView },
  { path: '/whatsnew', name: 'whatsnew', component: WhatsNewView },
  { path: '/associations-history', name: 'associations-history', component: AssociationsHistoryView },
  { path: '/auth', name: 'auth', component: LoginView },
  { path: '/auth-sso', name: 'auth-sso', component: LoginView },
  { path: '/account', name: 'account', component: AccountView, meta: { requiresAuth: true } },
  { path: '/following', name: 'following', component: FollowingView, meta: { requiresAuth: true } },
  { path: '/moderation/:tab?', name: 'moderation', component: ModerationView, meta: { requiresAuth: true } },
  { path: '/trackers', name: 'trackers', component: TrackersView, meta: { requiresAuth: true } },
  {
    path: '/trackers/:vendor/exchange-token',
    name: 'trackers-exchange-token',
    component: TrackersExchangeTokenView,
    meta: { requiresAuth: true },
  },
  { path: '/yeti/:document_id(\\d+)?/:page?', name: 'yeti', component: YetiView },
  { path: '/outings-stats', name: 'outings-stats', component: OutingsStatsView },
  { path: '/locate-images', name: 'locate-images', component: LocateImagesView, meta: { requiresAuth: true } },
  { path: '/sophie-picture-contest/:year(\\d+)?', name: 'sophie-picture-contest', component: SophiePictureContestView },
  { path: '/me', name: 'me', component: MeView },
  // the settings of the device and the preferences of the account, on one page. The former pages lead there: the
  // preferences to the part of the account
  { path: '/settings', name: 'settings', component: SettingsView },
  { path: '/preferences', name: 'preferences', redirect: { name: 'settings', hash: '#account' } },
  { path: '/app-settings', name: 'app-settings', redirect: { name: 'settings' } },
  // the favourites, and their offline copies (src/stores/favourites.ts). Its former name and URL kept: the service
  // worker, the reminders and the links of the app use them
  { path: '/offline', alias: '/favourites', name: 'offline', component: FavouritesView },
  // the outing drafts of the device (src/stores/outing-queue.ts); signed out, it says some wait for their author
  { path: '/drafts', name: 'drafts', component: DraftsView },
  { path: '/app-guide', name: 'app-guide', component: AppGuideView },

  // leaves the UI for the forum before any component is needed: vue-router's types want one on every route
  {
    path: '/forum',
    name: 'forum',
    beforeEnter() {
      location.href = config.urls.forum;
    },
  } as unknown as RouteRecordRaw,
];

// a component of a route, or the function lazy loading it
type Component = RouteComponent | (() => Promise<RouteComponent>);

const addDocumentTypeView = function (def: DocumentDefinition, viewComponent: Component, editionComponent: Component) {
  const prefix = documentPathPrefix(def.documentType);
  routes.push({
    path: prefix,
    name: def.documentType + 's',
    component: DocumentsView,
    // the view emits trigger-scroll once its data are there, for the router to restore the saved position
    meta: { triggersScroll: true },
  });

  routes.push({
    path: prefix + '/print',
    name: def.documentType + 's-print',
    component: DocumentsPrintingView,
  });

  routes.push({
    path: prefix + '/:id(\\d+)/:lang?/:title?',
    name: def.documentType,
    component: viewComponent,
    meta: { triggersScroll: true },
  });

  routes.push({
    path: prefix + '/version/:id(\\d+)/:lang/:version',
    name: def.documentType + '-version',
    component: viewComponent,
    meta: { triggersScroll: true },
  });

  routes.push({
    path: prefix + '/history/:id(\\d+)/:lang',
    name: def.documentType + '-history',
    component: HistoryView,
  });

  routes.push({
    path: prefix + '/edit/:id(\\d+)/:lang',
    name: def.documentType + '-edit',
    component: editionComponent,
    meta: { requiresAuth: true },
  });

  routes.push({
    path: prefix + '/add/:lang',
    name: def.documentType + '-add',
    component: editionComponent,
    meta: { requiresAuth: true },
  });

  routes.push({
    path: prefix + '/diff/:id(\\d+)/:lang/:versionFrom/:versionTo',
    name: def.documentType + '-diff',
    component: DiffView,
  });
};

addDocumentTypeView(constants.objectDefinitions.area, AreaView, AreaEditionView);
addDocumentTypeView(constants.objectDefinitions.article, ArticleView, ArticleEditionView);
addDocumentTypeView(constants.objectDefinitions.book, BookView, BookEditionView);
addDocumentTypeView(constants.objectDefinitions.image, ImageView, ImageEditionView);
addDocumentTypeView(constants.objectDefinitions.map, MapView, MapEditionView);
addDocumentTypeView(constants.objectDefinitions.outing, OutingView, OutingEditionView);
// the statistics of the GPS track of an outing (#5427): its static segment ranks above the :lang of the outing page
routes.push({
  path: documentPathPrefix('outing') + '/:id(\\d+)/statistics/:lang?',
  name: 'outing-statistics',
  component: OutingStatisticsView,
});
addDocumentTypeView(constants.objectDefinitions.profile, ProfileView, ProfileEditionView);
addDocumentTypeView(constants.objectDefinitions.route, RouteView, RouteEditionView);
addDocumentTypeView(constants.objectDefinitions.waypoint, WaypointView, WaypointEditionView);
addDocumentTypeView(constants.objectDefinitions.xreport, XreportView, XreportEditionView);

routes.push({ path: '/:pathMatch(.*)*', name: '404', component: NotFoundView });

// removes the trigger-scroll handler of the last navigation that waits for its view's data
let cancelPendingScroll: (() => void) | null = null;

// the same page, with only how it is shown changed in the query (the settings of its map, the view of a list)
function onlyDisplaySettingsChanged(to: RouteLocationNormalized, from: RouteLocationNormalized): boolean {
  if (to.path !== from.path || to.hash !== from.hash) return false;
  const keys = new Set([...Object.keys(to.query), ...Object.keys(from.query)]);
  let changed = false;
  for (const key of keys) {
    if (JSON.stringify(to.query[key]) === JSON.stringify(from.query[key])) continue;
    if (!DISPLAY_URL_KEYS.includes(key)) return false;
    changed = true;
  }
  return changed;
}

const router = createRouter({
  routes,
  history: config.routerMode === 'history' ? createWebHistory(import.meta.env.BASE_URL) : createWebHashHistory(),

  scrollBehavior(to, from, savedPosition) {
    // https://router.vuejs.org/guide/advanced/scroll-behavior.html#scroll-behavior
    // and
    // https://github.com/vuejs/vue-router/blob/dev/examples/scroll-behavior/app.js

    // the previous page left before its view triggered the scroll: forget its position, or the next view to trigger
    // the scroll would get it
    if (cancelPendingScroll) {
      cancelPendingScroll();
      cancelPendingScroll = null;
    }

    // the map writes its settings in the URL (base layer, slopes, overlays…), a list its view: the page stays where the user is, or
    // goes back at once to the saved position of a history entry, as the view, already there, will not trigger the
    // scroll
    if (onlyDisplaySettingsChanged(to, from)) {
      return savedPosition ?? false;
    }

    let position: ScrollToOptions = {};

    if (to.hash) {
      // actually, scroll behavior is not fired at initial load
      // so let useDocumentView() (views/document/utils/document-view.ts) handle hash use case, as it's the
      // only use case for a new-born tab
      // See https://github.com/vuejs/vue-router/issues/2358

      // when it will be fixed, remove scrollToHash function, and simply replace the return by this two lines :

      //   position.selector = to.hash;
      //   position.offset = { y: 50 }; // navbar height

      return false;
    } else if (savedPosition && !to.meta.triggersScroll) {
      // a view that does not trigger the scroll (home, portals…) would leave the page at the position of the previous
      // one: its saved position at once
      return savedPosition;
    } else if (savedPosition) {
      position = savedPosition;
    } else {
      // don't need to wait any data, scroll to top
      return { left: 0, top: 0 };
    }

    // we'll wait for trigger-scroll event
    return new Promise((resolve) => {
      // we add an once handler on the event
      // view will trigger it once data are present
      cancelPendingScroll = once('trigger-scroll', () => {
        cancelPendingScroll = null;
        resolve(position);
      });
    });
  },
});

// A provider answered to the production site for a pre-production or a preview: send the browser back there. Before
// the authentication guard (added later): the visitor is not necessarily logged in on the production site
router.beforeEach((to) => {
  if (to.name !== 'trackers-exchange-token') {
    return;
  }
  const target = relayTarget(String(to.params.vendor), to.query, document.cookie, window.location.origin);
  if (target) {
    forgetReturnUrl();
    window.location.replace(target);
    return false;
  }
});

// authentication guard. $user is installed on the app after the router is created: main.ts adds it, before the
// router starts the first navigation
export function addAuthenticationGuard(user: { readonly isLogged: boolean }) {
  router.beforeEach((to) => {
    if (to.matched.some((record) => record.meta.requiresAuth) && !user.isLogged) {
      // a track given in the fragment (#geom=) waits in the tab's storage: see setTrackAside()
      return { name: 'auth', query: { redirect: setTrackAside(to.fullPath) } };
    }
  });
}

export default router;
