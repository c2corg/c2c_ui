<template>
  <section class="section me-view">
    <div class="container">
      <header v-if="$user.isLogged" class="me-header">
        <div class="avatar" aria-hidden="true">
          <img v-if="avatarUrl && !avatarFailed" :src="avatarUrl" alt="" @error="avatarFailed = true" />
          <span v-else>{{ initial }}</span>
        </div>
        <div class="me-header-text">
          <p class="me-display-name">{{ $user.name || $user.userName }}</p>
          <p class="me-username">@{{ $user.userName }}</p>
          <router-link
            v-if="$user.id"
            :to="{ name: 'profile', params: { id: $user.id, lang: $user.lang } }"
            class="public-profile-link"
          >
            {{ $gettext('See my profile') }}
            <fa-icon icon="chevron-right" />
          </router-link>
        </div>
      </header>

      <div v-else class="me-header">
        <div class="avatar avatar-guest" aria-hidden="true">
          <fa-icon icon="user" />
        </div>
        <div class="me-header-text">
          <p class="me-display-name">{{ $gettext('Not logged in') }}</p>
          <p class="me-username">{{ $gettext('Log in to find your outings and contributions.') }}</p>
          <router-link :to="{ name: 'auth' }" class="button is-primary is-small me-signin">
            {{ $gettext('Login') }}
          </router-link>
        </div>
      </div>

      <template v-for="section of sections" :key="section.key">
        <h2 class="section-label">{{ section.label }}</h2>
        <ul class="action-grid">
          <li v-for="action of section.actions" :key="action.key">
            <component :is="action.to ? RouterLink : 'a'" v-bind="linkAttributes(action)" class="action-link">
              <span class="action-icon">
                <component :is="action.iconComponent" v-if="action.iconComponent" />
                <fa-icon v-else :icon="action.icon!" />
              </span>
              <span class="action-text">
                <span class="action-label">{{ action.label }}</span>
                <span v-if="action.desc" class="action-desc">{{ action.desc }}</span>
              </span>
              <fa-icon icon="chevron-right" class="action-chevron" />
            </component>
          </li>
        </ul>
        <button
          v-if="section.key === 'account'"
          type="button"
          class="button is-light is-fullwidth signout"
          @click="$user.signout()"
        >
          <fa-icon icon="right-from-bracket" />
          <span>&nbsp;{{ $gettext('Logout') }}</span>
        </button>
      </template>

      <footer class="footer-links">
        <router-link :to="{ name: 'article', params: { id: 106731 } }">{{ $gettext('Terms of use') }}</router-link>
        <span>·</span>
        <router-link :to="{ name: 'article', params: { id: 106728 } }">{{ $gettext('Licenses') }}</router-link>
        <span>·</span>
        <router-link :to="{ name: 'article', params: { id: 106726 } }">{{ $gettext('Association') }}</router-link>
      </footer>
    </div>
  </section>
</template>

<script setup lang="ts">
import { type Component, computed, ref, watch } from 'vue';
import { type RouteLocationRaw, RouterLink, useRouter } from 'vue-router';

import IconOuting from '@/components/generics/icons/document/IconOuting.vue';
import forum from '@/js/apis/forum';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { HELP_ROUTE, useAccountLinks } from '@/js/composables/main-menu';
import install from '@/pwa/install';
import { useAppSettingsStore } from '@/stores/app-settings';

defineOptions({ name: 'MeView' });

interface Action {
  key: string;
  label: string;
  desc?: string;
  iconComponent?: Component;
  icon?: string;
  to?: RouteLocationRaw;
  href?: string;
}

interface Section {
  key: string;
  label: string;
  actions: Action[];
}

const { $gettext, $user } = useGlobalProperties();
const appSettings = useAppSettingsStore();
const router = useRouter();

// the destinations of the account are those of the user menu of the navigation
const accountLinks = useAccountLinks();
const accountTo = (key: string) => accountLinks.value.find((link) => link.key === key)!.to;

const avatarFailed = ref(false);
const avatarUrl = computed(() => ($user.forumUsername ? forum.getUserAvatarUrl($user.forumUsername, 160) : null));
watch(avatarUrl, () => (avatarFailed.value = false));

const initial = computed(() => ($user.name || $user.userName || '?').charAt(0).toUpperCase());

const linkAttributes = (action: Action) => (action.to ? { to: action.to } : { href: action.href });

// a report sent from the site or the installed app carries the context a maintainer needs
const bugReportMailto = computed(() => {
  const lines = [
    $gettext('Please describe the problem above. Technical context:'),
    '',
    `URL: ${window.location.href}`,
    `Browser: ${window.navigator.userAgent}`,
    `Online: ${navigator.onLine ? 'yes' : 'no'}`,
    `Installed app: ${install.installed ? 'yes' : 'no'}`,
    `Theme: ${appSettings.effectiveTheme}, text size: ${appSettings.textSize}`,
  ];
  const subject = encodeURIComponent($gettext('Bug report — camptocamp.org'));
  return `mailto:dev@camptocamp.org?subject=${subject}&body=${encodeURIComponent(lines.join('\n'))}`;
});

const sections = computed<Section[]>(() => {
  const result: Section[] = [];

  // only the lists of the API that filter by user: outings by participant, and the wiki changes of the user,
  // which cover all document types
  if ($user.isLogged && $user.id) {
    const contributions: Action[] = [
      {
        key: 'outings',
        label: $gettext('My outings'),
        desc: $gettext('The outings I took part in'),
        iconComponent: IconOuting,
        to: accountTo('outings'),
      },
      {
        key: 'statistics',
        label: $gettext('My statistics'),
        desc: $gettext('My outings in figures and charts'),
        icon: 'chart-bar',
        to: accountTo('statistics'),
      },
      {
        key: 'changes',
        label: $gettext('My edits'),
        desc: $gettext('Routes, waypoints, images, articles I created or edited'),
        icon: 'edit',
        to: accountTo('changes'),
      },
    ];
    const drafts = accountLinks.value.find((link) => link.key === 'drafts');
    if (drafts) {
      contributions.splice(1, 0, {
        key: 'drafts',
        label: `${drafts.text} (${drafts.count})`,
        desc: $gettext('Outings in progress on this device, not published yet'),
        icon: 'file-lines',
        to: drafts.to,
      });
    }
    if (router.hasRoute('offline')) {
      contributions.push({
        key: 'offline',
        label: $gettext('Favourites'),
        desc: $gettext('Documents I bookmarked, and their offline copies'),
        icon: 'bookmark',
        to: { name: 'offline' },
      });
    }
    result.push({ key: 'contributions', label: $gettext('My contributions'), actions: contributions });

    result.push({
      key: 'account',
      label: $gettext('My account'),
      actions: [
        {
          key: 'following',
          label: $gettext('Following'),
          desc: $gettext('Their activity in your feed'),
          icon: 'heart',
          to: accountTo('following'),
        },
        {
          key: 'account',
          label: $gettext('Account'),
          desc: $gettext('Email, password, settings'),
          icon: 'check-circle',
          to: accountTo('account'),
        },
        {
          key: 'trackers',
          label: $gettext('Activity trackers'),
          desc: 'Strava, Suunto, Polar, Garmin…',
          icon: 'location-crosshairs',
          to: accountTo('trackers'),
        },
      ],
    });
  }

  // the device settings, and the preferences of the account when logged in: one page
  result.push({
    key: 'app',
    label: $gettext('Settings'),
    actions: [
      {
        key: 'settings',
        label: $gettext('Settings'),
        desc: $user.isLogged
          ? $gettext('Language, theme, text size, my activities and areas')
          : $gettext('Language, theme, text size'),
        icon: 'gears',
        to: { name: 'settings' },
      },
    ],
  });

  result.push({
    key: 'help',
    label: $gettext('Help and support'),
    actions: [
      {
        key: 'help',
        label: $gettext('Help'),
        desc: $gettext('User guide of Camptocamp'),
        icon: 'circle-info',
        to: HELP_ROUTE,
      },
      {
        key: 'app-guide',
        label: $gettext('App guide'),
        desc: $gettext('Install, get around, settings'),
        icon: 'mobile-screen',
        to: { name: 'app-guide' },
      },
      {
        key: 'contact',
        label: $gettext('Contact'),
        icon: 'envelope',
        to: { name: 'article', params: { id: 106727 } },
      },
      {
        key: 'bug',
        label: $gettext('Report a bug'),
        desc: $gettext('Opens an email with the context filled in'),
        icon: 'bug',
        href: bugReportMailto.value,
      },
    ],
  });

  return result;
});
</script>

<style scoped>
.me-header {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  background: var(--app-surface);
  border: 1px solid var(--app-border);
  padding: 1rem;
  margin-bottom: 1rem;
}

.avatar {
  flex: 0 0 auto;
  width: 56px;
  height: 56px;
  border-radius: 50%;
  background: linear-gradient(135deg, var(--c2c-color-base-c2c), #b26f1e);
  color: var(--c2c-white);
  font-size: 1.4rem;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
}

.avatar-guest {
  background: #e5e7eb;
  color: #6b7280;
  font-size: 1.6rem;
}

.me-header-text {
  flex: 1;
  min-width: 0;
}

/* plain paragraphs, not Bulma titles: their responsive word breaking cut user names in odd places */
.me-display-name {
  font-size: 1.1rem;
  font-weight: 700;
  color: var(--c2c-color-text);
  margin: 0;
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.me-username {
  font-size: 0.85rem;
  color: var(--app-text-muted);
  margin: 0.1rem 0 0.4rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.public-profile-link {
  font-size: 0.8rem;
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
}

.me-signin {
  margin-top: 0.4rem;
}

.section-label {
  font-size: 0.75rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--app-text-muted);
  margin: 1.25rem 0 0.4rem;
}

.action-grid {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.4rem;
}

.action-link {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.6rem 0.75rem;
  /* the cards of the site (CardContainer.vue, Bulma's card) */
  background: var(--app-surface);
  border: var(--c2c-card-border);
  border-radius: var(--c2c-radius);
  box-shadow: 0 2px 3px rgba(4%, 4%, 4%, 0.1);
  color: var(--c2c-color-text);
  text-decoration: none;
  transition: box-shadow 0.15s;

  &:hover,
  &:focus {
    text-decoration: none;
    box-shadow: var(--c2c-card-hover-shadow);
    color: var(--c2c-color-text);
  }

  /* as the entries of the desktop menu (MenuEntries.vue): the orange shows as a left border, here while pressed */
  &:active {
    box-shadow: inset 5px 0 0 var(--c2c-color-base-c2c-lighter);
  }
}

.action-icon {
  flex: 0 0 auto;
  width: 42px;
  height: 42px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  /* the icons of the desktop menu: the color of the text, no tile */
  color: var(--c2c-text);
}

.action-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.action-label {
  font-weight: 600;
  font-size: 0.9rem;
}

.action-desc {
  font-size: 0.7rem;
  color: var(--app-text-muted);
}

.action-chevron {
  color: #9ca3af;
  flex: 0 0 auto;
}

.signout {
  margin-top: 1.2rem;
}

.footer-links {
  margin-top: 1.5rem;
  padding-top: 1rem;
  border-top: 1px solid rgba(0, 0, 0, 0.08);
  text-align: center;
  font-size: 0.75rem;
  color: var(--app-text-muted);

  a {
    padding: 0 0.25rem;
  }
}
</style>
