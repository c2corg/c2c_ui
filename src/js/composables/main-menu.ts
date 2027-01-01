import { computed, type Component } from 'vue';
import type { RouteLocationRaw } from 'vue-router';

import { useGlobalProperties } from './global-properties';
import { useModerationCount, useModerationRoles } from './moderation';

import IconForum from '@/components/generics/icons/IconForum.vue';
import IconItinevert from '@/components/generics/icons/IconItinevert.vue';
import IconTopoguide from '@/components/generics/icons/IconTopoguide.vue';
import IconYeti from '@/components/generics/icons/IconYeti.vue';
import IconArticle from '@/components/generics/icons/document/IconArticle.vue';
import IconOuting from '@/components/generics/icons/document/IconOuting.vue';
import IconXreport from '@/components/generics/icons/document/IconXreport.vue';
import { EUROPE_BBOX } from '@/components/map/default-extents';
import config from '@/js/config';
import { uppercaseFirstLetter } from '@/js/vue-plugins/filters';
import { useOutingQueueStore } from '@/stores/outing-queue';

export interface MainMenuItem {
  key: string;
  label: string;
  // what the label means, in smaller text under it (beside it on a phone)
  detail?: string;
  // a page of the UI, or another site (the forum) by its address
  to?: RouteLocationRaw;
  href?: string;
  // the routes for which the entry is the current one
  match: string[];
  // an icon component, or the name of a font-awesome icon
  iconComponent?: Component;
  icon?: string;
  // a plain link, so that the page is refreshed when already on it
  reload?: boolean;
  // a count shown next to the label, when not zero
  badge?: number;
}

/** The entries of the main menu: the side menu of the site, and its drawer in the phone layout. */
export function useMainMenuItems() {
  const { $gettext } = useGlobalProperties();
  const { any: canModerate } = useModerationRoles();
  const actionable = useModerationCount();
  const label = uppercaseFirstLetter;

  return computed<MainMenuItem[]>(() => [
    {
      key: 'topoguide',
      label: label($gettext('Topoguide')),
      to: { name: 'topoguide' },
      match: ['topoguide', 'routes', 'waypoints', 'areas', 'route', 'waypoint', 'area'],
      iconComponent: IconTopoguide,
    },
    {
      key: 'outings',
      label: label($gettext('outings')),
      to: { name: 'outings', query: { qa: 'draft,great', bbox: EUROPE_BBOX } },
      match: ['outings', 'outing'],
      iconComponent: IconOuting,
    },
    {
      key: 'forum',
      label: label($gettext('Forum')),
      href: config.urls.forum,
      match: [],
      iconComponent: IconForum,
    },
    {
      key: 'articles',
      label: label($gettext('articles')),
      to: { name: 'articles' },
      match: ['articles', 'article'],
      iconComponent: IconArticle,
    },
    {
      key: 'itinevert',
      label: label($gettext('Itinevert')),
      to: { name: 'itinevert' },
      match: ['itinevert'],
      iconComponent: IconItinevert,
      reload: true,
    },
    // at the bottom: the home page links to them too, and the side menu scrolls when the window is too short
    {
      key: 'serac',
      // a name, the same in every language
      label: 'SERAC',
      detail: label($gettext('Accident database')),
      to: { name: 'serac' },
      match: ['serac', 'xreports', 'xreport'],
      iconComponent: IconXreport,
    },
    {
      key: 'yeti',
      label: label($gettext('yeti')),
      detail: $gettext('Avalanche risk management'),
      to: { name: 'yeti' },
      match: ['yeti'],
      iconComponent: IconYeti,
    },
    // the waypoints, on the map with the density of the outings and of the routes (the overlays)
    {
      key: 'map',
      label: label($gettext('map')),
      to: { name: 'waypoints-map', query: { overlays: 'outing,route' } },
      match: ['waypoints-map'],
      icon: 'map',
    },
    // the avalanche danger and the snow of all the regions
    {
      key: 'conditions',
      label: label($gettext('conditions')),
      to: { name: 'conditions' },
      match: ['conditions'],
      icon: 'snowflake',
    },
    // the outings of the other sites, next to those of c2c
    {
      key: 'metaskirando',
      label: label($gettext('Metaskirando')),
      to: { name: 'metaskirando' },
      match: ['metaskirando'],
      icon: 'rss',
    },
    // for the moderators of the topoguide or of the forum
    ...(canModerate.value
      ? [
          {
            key: 'moderation',
            label: $gettext('Moderation'),
            to: { name: 'moderation' },
            match: ['moderation'],
            icon: 'broom',
            badge: actionable.value,
          },
        ]
      : []),
  ]);
}

// the document types of the creation menu (the "+" button of the navigation and of the top bar of the phone layout)
export const ADDABLE_TYPES = ['outing', 'route', 'waypoint', 'article', 'book', 'xreport'];

// the help article of the site
export const HELP_ROUTE: RouteLocationRaw = { name: 'article', params: { id: 106732 } };

export interface AccountLink {
  key: string;
  text: string;
  to: RouteLocationRaw;
  icon?: string;
  iconComponent?: string;
  // a count shown next to the text, when not zero
  count?: number;
}

/**
 * The destinations of the account of the signed in user: the user menu of the navigation, and the Me page. The
 * moderation page is not one of them: the main menu links it.
 */
export function useAccountLinks() {
  const { $gettext, $user } = useGlobalProperties();
  const queue = useOutingQueueStore();

  return computed<AccountLink[]>(() => [
    { key: 'profile', to: { name: 'profile', params: { id: $user.id } }, text: $gettext('My profile'), icon: 'user' },
    { key: 'account', to: { name: 'account' }, text: $gettext('My account'), icon: 'check-circle' },
    // the favourites of every type; the map of the favourite routes is a button of their page
    { key: 'favourites', to: { name: 'offline' }, text: $gettext('Favourites'), icon: 'bookmark' },
    { key: 'trackers', to: { name: 'trackers' }, text: $gettext('Activity trackers'), icon: 'location-crosshairs' },
    {
      key: 'outings',
      to: { name: 'outings', query: { u: $user.id } },
      text: $gettext('My outings'),
      iconComponent: 'icon-outing',
    },
    // the outings in progress on this device: only when there are some
    ...(queue.pending.length
      ? [
          {
            key: 'drafts',
            to: { name: 'drafts' },
            text: $gettext('My drafts'),
            icon: 'file-lines',
            count: queue.pending.length,
          },
        ]
      : []),
    {
      key: 'statistics',
      to: { name: 'outings-stats', query: { u: $user.id } },
      text: $gettext('My statistics'),
      icon: 'chart-bar',
    },
    {
      key: 'changes',
      to: { name: 'whatsnew', query: { u: $user.id } },
      text: $gettext('My changes'),
      icon: 'edit',
    },
    { key: 'following', to: { name: 'following' }, text: $gettext('My followed users'), icon: 'heart' },
    // the device settings and the preferences of the account, on one page
    { key: 'settings', to: { name: 'settings' }, text: $gettext('Settings'), icon: 'gears' },
  ]);
}
