// The accesses suggested in the form of a document that has none (AccessPanel.vue), so that its page shows how to get
// there. Linking one only adds it to the waypoints of the form: it is saved with the document, and nothing else is.
//
//   const access = useAccessSuggestions(document); // the edition views
//
// Asked again when the document moves or gets another waypoint, after a pause: the track may be being drawn.

import { computed, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue';

import c2c, { type AccessSuggestionsRequest } from '@/js/apis/c2c';
import type { SuggestedAccess } from '@/js/apis/c2c/schemas';
import { useGlobalProperties } from '@/js/composables/global-properties';
import { lineCoordinates } from '@/js/geo/geometry';
import { toLonLat } from '@/js/geo/projection';
import type { MessageParams } from '@/js/translations';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

export const PAUSE_MS = 1000;
// the API takes 100 at most
const WAYPOINTS_MAX = 100;

/** An access of the panel: one suggested, or one found by its name (no distance, maybe no point) */
export type Access = Omit<SuggestedAccess, 'geometry'> & { geometry: { geom: string } | null };

export type AccessSuggestions = {
  /** Whether the form had no access, since it opened or at some time, and needs one */
  shown: Ref<boolean>;
  /** Unplaced: neither on the map nor linked to a waypoint, nothing to search from */
  status: Ref<'unplaced' | 'loading' | 'ready' | 'error'>;
  suggestions: Ref<Access[]>;
  /** The accesses among the waypoints of the form */
  linked: Ref<Access[]>;
  link(access: Access | C2cDocument): void;
  unlink(access: Access): void;
  /** Whether the form of a new access is open: the panel stays, whatever the document becomes */
  creating: Ref<boolean>;
  /** Whether that access is being created: the document is saved after it, not to miss its link */
  savingCreation: Ref<boolean>;
  retry(): void;
};

/** A waypoint of a document or of the search, as an access of the panel */
export const accessOf = (waypoint: C2cDocument, title: string): Access => ({
  document_id: waypoint.document_id!,
  title: title || null,
  elevation: waypoint.elevation ?? null,
  public_transportation_rating: waypoint.public_transportation_rating ?? null,
  geometry: waypoint.geometry?.geom ? { geom: waypoint.geometry.geom } : null,
  distance_km: null,
  access_of: null,
});

/** Whether the API refused a link, or its removal, because it is done already (its answer was lost, or by someone else) */
export function isDoneAlready(error: unknown) {
  const { response } = (error ?? {}) as {
    response?: { status?: number; data?: { errors?: { description?: unknown }[] } };
  };
  const description = response?.status === 400 ? response.data?.errors?.[0]?.description : null;
  return (
    description === 'association (or its back-link) exists already' || description === 'association does not exist'
  );
}

type Gettext = (msgid: string, context?: string | MessageParams, params?: MessageParams) => string;

/** The elevation, distance and public transport of an access */
export function describeAccess(access: Access, $gettext: Gettext): string {
  const details: string[] = [];
  if (access.elevation !== null) {
    details.push(`${access.elevation} m`);
  }
  if (access.distance_km !== null) {
    details.push($gettext('%{km} km', { km: Math.round(access.distance_km * 10) / 10 }));
  }
  if (access.public_transportation_rating) {
    details.push($gettext(access.public_transportation_rating, 'public_transportation_ratings'));
  }
  return details.join(' · ');
}

type Ngettext = (msgid: string, plural: string, n: number, params?: MessageParams) => string;

/** How many of the tracks of the outings start or end near an access */
export function describeTracks(access: Access, $ngettext: Ngettext): string {
  const n = access.outings ?? 0;
  const total = access.outings_with_track;
  if (!total) {
    // an older API does not tell among how many
    return $ngettext(
      'The track of %{n} outing starts or ends nearby',
      'The tracks of %{n} outings start or end nearby',
      n
    );
  }
  // the API reads the last ones only
  return $ngettext(
    '%{n} of the %{total} latest tracks starts or ends nearby',
    '%{n} of the %{total} latest tracks start or end nearby',
    n,
    { total }
  );
}

const CLIMBING_SITES = ['climbing_outdoor', 'climbing_indoor', 'waterfall'];

/** What is reached from the accesses: a route, a hut or a climbing site; null for the others */
export type Reached = 'route' | 'hut' | 'climbing_site';
export function reachedKind(document: C2cDocument): Reached | null {
  if (document.type === 'r') {
    return 'route';
  }
  if (document.waypoint_type === 'hut') {
    return 'hut';
  }
  // the indoor ones have an address
  return ['climbing_outdoor', 'waterfall'].includes(document.waypoint_type ?? '') ? 'climbing_site' : null;
}

// the rules of the API (v6_api views/missing_access.py)
function needsAccess(document: C2cDocument) {
  switch (reachedKind(document)) {
    case 'route':
      return routeNeedsAccess(document);
    case 'hut':
      return true;
    case 'climbing_site':
      return siteNeedsAccess(document);
    default:
      return false;
  }
}

// a sector is reached through its site; a waterfall is a climbing site for the ice climbing only
function siteNeedsAccess({ waypoint_type, associations }: C2cDocument) {
  if (associations?.waypoints?.some((parent) => CLIMBING_SITES.includes(parent.waypoint_type ?? ''))) {
    return false;
  }
  return (
    waypoint_type !== 'waterfall' ||
    !!associations?.all_routes?.documents.some((route) => route.activities?.includes('ice_climbing'))
  );
}

// the slacklines have no access most often, and the routes of a climbing site are reached through it (a waterfall is one
// for the ice climbing only)
export function routeNeedsAccess(document: C2cDocument) {
  const activities = (document.activities ?? []) as string[];
  if (activities.length === 1 && activities[0] === 'slacklining') {
    return false;
  }
  const main = document.associations?.waypoints?.find((w) => w.document_id === document.main_waypoint_id);
  return !(
    ['climbing_outdoor', 'climbing_indoor'].includes(main?.waypoint_type ?? '') ||
    (main?.waypoint_type === 'waterfall' && activities.includes('ice_climbing'))
  );
}

/** The first point of the track of a document, in longitude and latitude */
export function trackStart(document: C2cDocument): [number, number] | null {
  const detail = document.geometry?.geom_detail;
  return lonLat(() => detail && lineCoordinates(JSON.parse(detail)).find((line) => line.length)?.[0]);
}

// where the document starts: the first point of its track, or its point
function positionOf(document: C2cDocument): [number, number] | null {
  const geom = document.geometry?.geom;
  return trackStart(document) ?? lonLat(() => geom && (JSON.parse(geom) as { coordinates: number[] }).coordinates);
}

function lonLat(read: () => number[] | '' | null | undefined): [number, number] | null {
  try {
    const start = read();
    if (start) {
      const [lon, lat] = toLonLat(start);
      return [lon, lat];
    }
  } catch {
    // no geometry to read: as without one
  }
  return null;
}

export const isAccess = (waypoint: C2cDocument) => waypoint.waypoint_type === 'access';

export function useAccessSuggestions(document: Ref<C2cDocument | undefined>): AccessSuggestions {
  const { $documentUtils, $language } = useGlobalProperties();

  const waypoints = computed(() => document.value?.associations?.waypoints ?? []);
  // the access of a waypoint can be its parent or its child
  const neighbours = computed(() => [
    ...waypoints.value,
    ...((document.value?.type === 'w' && document.value.associations?.waypoint_children) || []),
  ]);

  const toAccess = (waypoint: C2cDocument) => accessOf(waypoint, $documentUtils.getDocumentTitle(waypoint));
  const linked = computed(() => neighbours.value.filter(isAccess).map(toAccess));

  // once without access, the panel stays with the accesses linked since, to undo them or to add the other end
  const wasMissing = ref(false);
  watch(
    [document, () => linked.value.length],
    ([current, count], [former]) => {
      if (current !== former) {
        wasMissing.value = false;
      }
      if (current && !count) {
        wasMissing.value = true;
      }
    },
    { immediate: true }
  );
  const creating = ref(false);
  const savingCreation = ref(false);
  const shown = computed(
    () => !!document.value && (creating.value || (wasMissing.value && needsAccess(document.value)))
  );

  // without the accesses: linking one does not change the list under the pointer
  const request = computed<AccessSuggestionsRequest | null>(() => {
    if (!shown.value) {
      return null;
    }
    const position = positionOf(document.value!);
    if (document.value!.type !== 'r') {
      return position && { position, waypoints: [] };
    }
    const ids = waypoints.value.filter((w) => !isAccess(w)).map((w) => w.document_id!);
    if (!position && !ids.length) {
      return null;
    }
    return { position, waypoints: ids.slice(0, WAYPOINTS_MAX), route: document.value!.document_id };
  });

  const suggestions = shallowRef<Access[]>([]);
  const answered = ref<'loading' | 'ready' | 'error'>('loading');
  const status = computed(() => (request.value ? answered.value : 'unplaced'));

  // the answer of the last call only is kept
  let calls = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function load() {
    const call = ++calls;
    clearTimeout(timer);
    if (!request.value) {
      return;
    }
    // the former ones stay until the answer
    if (!suggestions.value.length) {
      answered.value = 'loading';
    }
    c2c.getAccessSuggestions(request.value).then(
      ({ data }) => {
        if (call === calls) {
          suggestions.value = data.accesses;
          answered.value = 'ready';
        }
      },
      () => {
        if (call === calls) {
          suggestions.value = [];
          answered.value = 'error';
        }
      }
    );
  }

  watch(
    () => JSON.stringify(request.value),
    (_, former) => {
      clearTimeout(timer);
      // the answer to come is the one of the former place
      calls++;
      if (!request.value) {
        suggestions.value = [];
      } else if (!former || former === 'null') {
        load();
      } else {
        timer = setTimeout(load, PAUSE_MS);
      }
    },
    { immediate: true }
  );

  onScopeDispose(() => {
    clearTimeout(timer);
    calls++;
  });

  // as the search gives the waypoints, for its card and the map
  const toWaypoint = (access: Access): C2cDocument => ({
    document_id: access.document_id,
    type: 'w',
    waypoint_type: 'access',
    elevation: access.elevation,
    public_transportation_rating: access.public_transportation_rating as C2cDocument['public_transportation_rating'],
    geometry: { geom: access.geometry?.geom ?? null },
    locales: [{ lang: $language.current ?? 'fr', title: access.title }],
    areas: [],
  });

  return {
    shown,
    status,
    suggestions,
    linked,
    creating,
    savingCreation,
    link: (access) =>
      $documentUtils.addAssociation(document.value!, 'type' in access ? access : toWaypoint(access as Access)),
    unlink: (access) => {
      const associations = document.value!.associations!;
      for (const list of ['waypoints', 'waypoint_children'] as const) {
        if (associations[list]) {
          associations[list] = associations[list].filter((w) => w.document_id !== access.document_id);
        }
      }
    },
    retry: load,
  };
}
