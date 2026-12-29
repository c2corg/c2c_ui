// The question asked to the author of a new outing, on its page (RouteAccessCard.vue): does its route, which has no
// access, start from the one near the track? When none is near, where does it start: an access to create, or to find by
// its name. Linking it saves nothing else of the route, and makes no version of it.
//
// Asked during the day after the creation, wherever the outing was published from (the form, a draft of the device), for
// an outing with a track and a single route: with several, nothing tells whose access it is. Once per route, not during
// the week after a "Not now", and never after "Do not ask me again" (kept on the account).
// Never for a route that a moderator told needs no access.

import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';

import c2c from '@/js/apis/c2c';
import type DocumentService from '@/js/apis/c2c/DocumentService';
import type { Outing } from '@/js/apis/c2c/schemas';
import { type Access, accessOf, isAccess, isDoneAlready, routeNeedsAccess } from '@/js/composables/access-suggestions';
import { distance, lineCoordinates } from '@/js/geo/geometry';
import { toLonLat } from '@/js/geo/projection';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';
import { useSyncedPreferencesStore } from '@/stores/synced-preferences';
import { useUserStore } from '@/stores/user';

const DAY_MS = 24 * 3600 * 1000;
/** How long after its creation an outing asks */
export const ASKED_DURING_MS = DAY_MS;
/** No question after a "Not now" */
export const PAUSE_MS = 7 * DAY_MS;
/** How far from an access a track starts or ends, as the API counts them (v6_api views/missing_access.py) */
export const NEAR_METERS = 1000;
const ROUTES_MAX = 50;
// the API takes 100 at most
const WAYPOINTS_MAX = 100;

const OFF = 'route_question.off';
const NOT_NOW = 'route_question.not_now';
const ASKED = 'route_question.asked';
// the route, and the outing it was asked on, 0 once answered
type Asked = [route: number, outing: number];

/** The first and last positions of a track, in longitude and latitude */
type Ends = { start: number[]; end: number[] };

function endsOf(geomDetail: string | null | undefined): Ends | null {
  try {
    const lines = lineCoordinates(geomDetail ? JSON.parse(geomDetail) : null).filter((line) => line.length);
    return lines.length ? { start: toLonLat(lines[0][0]), end: toLonLat(lines.at(-1)!.at(-1)!) } : null;
  } catch {
    // no geometry to read: as without one
    return null;
  }
}

/** The end of the track the access is the nearest to, the start when both are near, and how far it is */
export type Nearest = { end: 'start' | 'end'; meters: number };

function nearestEnd(access: Access, ends: Ends): Nearest | null {
  if (!access.geometry) {
    return null;
  }
  const place = toLonLat((JSON.parse(access.geometry.geom) as { coordinates: number[] }).coordinates);
  const start = distance(place, ends.start);
  const end = distance(place, ends.end);
  return start <= NEAR_METERS || start <= end ? { end: 'start', meters: start } : { end: 'end', meters: end };
}

export function useRouteAccessQuestion(outing: Outing) {
  const preferences = useSyncedPreferencesStore();
  const user = useUserStore();

  const ends = endsOf(outing.geometry?.geom_detail);
  const routes = outing.associations?.routes ?? [];
  const routeId = routes.length === 1 ? routes[0].document_id! : null;

  const asked = () => preferences.get<Asked[]>(ASKED) ?? [];
  const isRecent = () => {
    const age = Date.now() - Date.parse(outing.author?.created_at ?? '');
    return age < ASKED_DURING_MS;
  };
  // read again when the preferences of the account arrive: refused on another device meanwhile
  const allowed = computed(
    () =>
      routeId !== null &&
      ends !== null &&
      user.id !== null &&
      outing.author?.user_id === user.id &&
      isRecent() &&
      preferences.get<boolean>(OFF) !== true &&
      !(Date.now() - Date.parse(preferences.get<string>(NOT_NOW) ?? '') < PAUSE_MS) &&
      // asked on this outing and not answered: still there when the page is opened again
      !asked().some(([route, on]) => route === routeId && on !== outing.document_id)
  );

  const route = shallowRef<C2cDocument | null>(null);
  /** The accesses near an end of the track, those of the most outings first */
  const accesses = shallowRef<Access[]>([]);
  /** The one of the question; null while none is near the track, nor chosen */
  const access = shallowRef<Access | null>(null);
  const linked = ref(false);
  const linking = ref(false);
  const failed = ref(false);
  /** Whether the form of a new access is open: the question stays, whatever is told on another device meanwhile */
  const creating = ref(false);
  // an access was created, and is not linked yet: the question stays too, to link it again
  const unlinked = ref(false);

  const isAuthor = () => user.id !== null && user.id === outing.author?.user_id;
  const shown = computed(
    () => linked.value || (route.value !== null && (allowed.value || creating.value || (unlinked.value && isAuthor())))
  );
  const nearest = computed(() => access.value && nearestEnd(access.value, ends!));

  const remember = (on: number) =>
    preferences.set(
      ASKED,
      [...asked().filter(([id]) => id !== routeId), [routeId!, on] satisfies Asked].slice(-ROUTES_MAX)
    );

  let left = false;
  onScopeDispose(() => {
    left = true;
  });

  async function load() {
    const response = await (c2c.route as DocumentService).get(routeId!);
    const data = response.data as C2cDocument;
    const waypoints = data.associations?.waypoints;
    // merged into another one: no associations
    if (!waypoints || waypoints.some(isAccess) || !routeNeedsAccess(data)) {
      return;
    }
    const { data: suggestions } = await c2c.getAccessSuggestions({
      position: [ends!.start[0], ends!.start[1]],
      waypoints: waypoints.map((waypoint) => waypoint.document_id!).slice(0, WAYPOINTS_MAX),
      route: routeId!,
    });
    // a moderator told it needs none
    if (suggestions.dismissed) {
      return;
    }
    const near = suggestions.accesses.filter((found) => (nearestEnd(found, ends!)?.meters ?? Infinity) <= NEAR_METERS);
    if (left || !allowed.value) {
      return;
    }
    route.value = data;
    accesses.value = near;
    access.value = near[0] ?? null;
    remember(outing.document_id!);
  }

  // signed in, or the preferences read, after the page: asked then. A question less when the API does not answer
  let loaded = false;
  watch(
    allowed,
    (now) => {
      if (now && !loaded) {
        loaded = true;
        load().catch(() => undefined);
      }
    },
    { immediate: true }
  );

  async function link() {
    // signed out, or in as someone else, while the access was being created: not in their name. The question comes back
    // to the author, with the access created among those near the track
    if (linking.value || !isAuthor()) {
      return;
    }
    linking.value = true;
    failed.value = false;
    try {
      await c2c.association.create(
        { document_id: access.value!.document_id, type: 'w' },
        { document_id: routeId!, type: 'r' }
      );
      linked.value = true;
    } catch (error) {
      // by someone else meanwhile
      linked.value = isDoneAlready(error);
      failed.value = !linked.value;
    } finally {
      linking.value = false;
    }
    // signed out meanwhile: the preferences are those of the visitors, or of another account
    if (linked.value && isAuthor()) {
      remember(0);
    }
  }

  /** The question on another access, near the track or found by its name */
  function choose(other: Access) {
    failed.value = false;
    access.value = other;
  }

  return {
    shown,
    route,
    accesses,
    access,
    nearest,
    linked,
    linking,
    failed,
    link,
    choose,
    creating,
    /** The access just created: linked, or left in the question to try again, never created twice */
    linkCreated(created: C2cDocument, title: string) {
      choose(accessOf(created, title));
      creating.value = false;
      unlinked.value = true;
      return link();
    },
    notNow() {
      unlinked.value = false;
      remember(0);
      preferences.set(NOT_NOW, new Date().toISOString());
    },
    neverAgain() {
      unlinked.value = false;
      preferences.set(OFF, true);
    },
  };
}
