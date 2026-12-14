// The outings of the partner sites listed by /metaskirando: the filters (kept in the URL query, so that a list can be
// shared), the last answer of GET /partner-outings, and the state of the request.
import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import type { LocationQuery, LocationQueryRaw } from 'vue-router';

import { isHttpError } from '@/js/apis/http';
import service, {
  type PartnerOuting,
  type PartnerSourceHealth,
  type PartnerTrack,
} from '@/js/apis/partner-outings-service';
import { distance } from '@/views/portals/metaskirando/close-partner-outings';
import { createVisitTracker } from '@/views/portals/metaskirando/new-since-visit';
import { outingPosition } from '@/views/portals/metaskirando/partner-outings-map';
import { filterByText, toId } from '@/views/portals/metaskirando/text-filter';

// `bbox`: the extent of the map, [xmin, ymin, xmax, ymax] in EPSG:3857, or null
// `steep`: only the steep outings (`steep=1` in the URL)
// `sources`: the sources to list, 'c2c' included; none means all of them
// `q`: a text the loaded outings must hold: it filters on the client, the API does not see it
export type PartnerOutingsFilters = {
  areas: number[];
  activities: string[];
  bbox: number[] | null;
  steep: boolean;
  sources: string[];
  q: string;
};

export const emptyFilters = (): PartnerOutingsFilters => ({
  areas: [],
  activities: [],
  bbox: null,
  steep: false,
  sources: [],
  q: '',
});

// the values of a query parameter, comma separated or repeated
function listOf(value: LocationQuery[string] | undefined): string[] {
  return [value ?? []]
    .flat()
    .flatMap((part) => (part ?? '').split(','))
    .map((part) => part.trim())
    .filter(Boolean);
}

// the four numbers of a bbox parameter, null when it is not one
function bboxOf(value: LocationQuery[string] | undefined): number[] | null {
  const bbox = listOf(value).map(Number);
  return bbox.length === 4 && bbox.every(Number.isFinite) && bbox[0] < bbox[2] && bbox[1] < bbox[3] ? bbox : null;
}

// the outings are listed by weeks: the last 7 days, then one more week on demand
export const WEEK_DAYS = 7;
// the rows of one request (the API accepts 200 at most), and the requests of a week at most
export const PAGE_SIZE = 200;
export const MAX_PAGES = 5;

/** YYYY-MM-DD of a date, in the time zone of the browser */
export const localDay = (date: Date) =>
  new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);

/** The `date` parameter of a week: `index` 0 is the last 7 days to `today`, 1 the 7 days before... */
export function weekRange(index: number, today = new Date()): string {
  const day = (offset: number) =>
    localDay(new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset, 12));
  return `${day((index + 1) * WEEK_DAYS - 1)},${day(index * WEEK_DAYS)}`;
}

// the point the outings of a day are sorted from, before the map or the browser tells a better one: the Alps
export const DEFAULT_CENTER: [number, number] = [6.5, 45.8];

export const usePartnerOutingsStore = defineStore('partner-outings', () => {
  const filters = ref<PartnerOutingsFilters>(emptyFilters());
  const items = ref<PartnerOuting[]>([]);
  const total = ref(0);
  const sources = ref<PartnerSourceHealth[]>([]);
  // the sources with their site name and url (GET /partner-outings/sources), by source id; the list answer has neither
  const sourceSites = ref<Record<string, PartnerSourceHealth>>({});
  const loading = ref(false);
  const error = ref<unknown>(null);
  // the weeks loaded (see `weekRange`), and the load of one more running
  const weeks = ref(0);
  const loadingMore = ref(false);
  // the oldest day listed, YYYY-MM-DD
  const since = computed(() => (weeks.value ? weekRange(weeks.value - 1).split(',')[0] : null));

  let controller: AbortController | null = null;

  // the tracks loaded (GET /partner-outings/{id}/track), by outing id; null: the API has none for this outing
  const tracks = ref<Record<string, PartnerTrack | null>>({});
  const trackRequests = new Map<string, Promise<PartnerTrack | null>>();

  // "new since last visit": the ids of the outings that no visit of their source showed before. The tracker lives as
  // long as a visit of the page: see `startVisit`
  let tracker = createVisitTracker();
  const newIds = ref<string[]>([]);
  const onlyNew = ref(false);

  // the outings the text filter shows: only those are recorded as shown
  const shownByText = (items: PartnerOuting[]) => filterByText(items, filters.value.q);

  /** Records the outings the text filter shows, and tells which of all the loaded ones are new. */
  function recordShown() {
    tracker.observe(shownByText(items.value));
    newIds.value = items.value.filter(tracker.isNew).map((item) => item.id);
  }

  /**
   * Starts a visit when the page is entered: the comparison of a visit still going on (see new-since-visit.ts) is kept,
   * a later one compares with the visit that ended.
   */
  function startVisit() {
    tracker = createVisitTracker();
    onlyNew.value = false;
    newIds.value = [];
  }

  /** Leaves the page: a request still running is aborted, its answer is never recorded as shown. */
  function leave() {
    controller?.abort();
    controller = null;
    loading.value = false;
    loadingMore.value = false;
  }

  // the outings the filters keep: the loaded ones, narrowed by the text and, when asked, to the new ones
  const visibleItems = computed(() =>
    filterByText(items.value, filters.value.q).filter((item) => !onlyNew.value || newIds.value.includes(item.id))
  );

  // the sources to offer as chips: c2c, the sources of the registry, and those the filter names
  const sourceIds = computed(() => [
    ...new Set([
      'c2c',
      ...Object.keys(sourceSites.value),
      ...sources.value.map((source) => source.source),
      ...filters.value.sources,
    ]),
  ]);

  // the point the outings of a day are sorted from, in longitude, latitude: the centre of the map once the user moved
  // it, else the position the browser gives, else the Alps (see the page)
  const center = ref<[number, number]>(DEFAULT_CENTER);

  // the distance of each loaded outing to the centre, in metres; Infinity without a location
  const distances = computed(() => {
    const result = new Map<string, number>();
    for (const item of items.value) {
      const position = outingPosition(item);
      result.set(item.id, position ? distance(position, center.value) : Infinity);
    }
    return result;
  });

  // the outings per date (YYYY-MM-DD), the newest date first; inside a date the closest to the centre first, those
  // without a location last in the order of the API
  const itemsByDate = computed(() => {
    const groups: Record<string, PartnerOuting[]> = {};
    for (const item of visibleItems.value) {
      (groups[item.date] ??= []).push(item);
    }
    const far = (item: PartnerOuting) => distances.value.get(item.id) ?? Infinity;
    for (const group of Object.values(groups)) {
      // a stable sort: the outings at the same distance keep the order of the API
      group.sort((a, b) => (far(a) === far(b) ? 0 : far(a) < far(b) ? -1 : 1));
    }
    return Object.fromEntries(Object.entries(groups).sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0)));
  });

  /**
   * The outings of the filters in one week: a first request, then the next pages at once when the week has more than
   * one, `MAX_PAGES` at most.
   */
  async function fetchWeek(index: number, lang: string | undefined, signal: AbortSignal) {
    const query = {
      a: filters.value.areas,
      act: filters.value.activities,
      bbox: filters.value.bbox ?? undefined,
      steep: filters.value.steep || undefined,
      sources: filters.value.sources.length ? filters.value.sources : undefined,
      date: weekRange(index),
      limit: PAGE_SIZE,
      pl: lang,
    };
    const first = await service.getAll(query, signal);
    const pages = first.items.length < PAGE_SIZE ? 1 : Math.min(MAX_PAGES, Math.ceil(first.total / PAGE_SIZE));
    const next = await Promise.all(
      Array.from({ length: pages - 1 }, (_, i) => service.getAll({ ...query, offset: (i + 1) * PAGE_SIZE }, signal))
    );
    // a page may repeat an outing the harvest added meanwhile
    const seen = new Set<string>();
    const all = [first, ...next]
      .flatMap((answer) => answer.items)
      .filter((item) => !seen.has(item.id) && seen.add(item.id));
    return { items: all, total: first.total, sources: first.sources };
  }

  /**
   * Loads the last week of outings of the filters. A request still running, or a load of one more week, is aborted: its
   * answer never reaches the state.
   */
  async function load(lang?: string) {
    controller?.abort();
    const current = (controller = new AbortController());
    loading.value = true;
    loadingMore.value = false;
    error.value = null;
    try {
      const answer = await fetchWeek(0, lang, current.signal);
      if (controller !== current) {
        return;
      }
      items.value = answer.items;
      total.value = answer.total;
      sources.value = answer.sources;
      weeks.value = 1;
      recordShown();
    } catch (e) {
      // replaced by a newer load (or aborted by it): that one owns the state
      if (controller !== current || (isHttpError(e) && e.code === 'ERR_CANCELED')) {
        return;
      }
      error.value = e;
      items.value = [];
      total.value = 0;
      weeks.value = 0;
    } finally {
      if (controller === current) {
        loading.value = false;
        controller = null;
      }
    }
  }

  /** Adds the week before the ones listed. A new load of the filters aborts it; a failure leaves the list as it is. */
  async function loadMoreWeek(lang?: string) {
    if (loading.value || loadingMore.value || !weeks.value) {
      return;
    }
    const current = (controller = new AbortController());
    loadingMore.value = true;
    try {
      const answer = await fetchWeek(weeks.value, lang, current.signal);
      if (controller !== current) {
        return;
      }
      const known = new Set(items.value.map((item) => item.id));
      items.value = [...items.value, ...answer.items.filter((item) => !known.has(item.id))];
      total.value += answer.total;
      weeks.value++;
      recordShown();
    } catch {
      // the button stays: one more click tries again
    } finally {
      if (controller === current) {
        loadingMore.value = false;
        controller = null;
      }
    }
  }

  /** Loads the site name and url of the sources; the footer falls back to the ids when this fails. */
  async function loadSources() {
    try {
      const list = await service.getSources();
      sourceSites.value = Object.fromEntries(list.map((source) => [source.source, source]));
    } catch {
      // only the names of the sources: the list shows without them
    }
  }

  /**
   * Loads the track of an outing once: the answer, or null when the API has none (404), stays in `tracks`. Another
   * failure is not kept, so that a later call tries again.
   */
  function loadTrack(id: string): Promise<PartnerTrack | null> {
    if (id in tracks.value) {
      return Promise.resolve(tracks.value[id]);
    }
    let request = trackRequests.get(id);
    if (!request) {
      request = service
        .getTrack(id)
        .then((track) => (tracks.value[id] = track))
        .catch((e) => {
          if (isHttpError(e) && e.response?.status === 404) {
            return (tracks.value[id] = null);
          }
          return null;
        })
        .finally(() => trackRequests.delete(id));
      trackRequests.set(id, request);
    }
    return request;
  }

  /** Turns a source on or off in the chips. All of them on is no filter: `sources` is then empty, and never all off. */
  function toggleSource(source: string) {
    const all = sourceIds.value;
    const selected = filters.value.sources.length ? filters.value.sources : all;
    const next = selected.includes(source) ? selected.filter((s) => s !== source) : [...selected, source];
    filters.value = {
      ...filters.value,
      sources: next.length === 0 || all.every((s) => next.includes(s)) ? [] : all.filter((s) => next.includes(s)),
    };
  }

  /**
   * Sets the filters from the parameters of a route query (`a`, `act`, `bbox`, `steep`, `sources`, `q`); what is not
   * valid is dropped.
   */
  function fromRouteQuery(query: LocationQuery) {
    filters.value = {
      areas: listOf(query.a)
        .map(toId)
        .filter((id): id is number => id !== null),
      activities: listOf(query.act),
      bbox: bboxOf(query.bbox),
      steep: listOf(query.steep).some((value) => ['1', 'true', 'on'].includes(value.toLowerCase())),
      sources: listOf(query.sources),
      q: (Array.isArray(query.q) ? query.q[0] : query.q)?.trim() ?? '',
    };
  }

  /** The route query of the filters: the empty ones are left out. */
  function toRouteQuery(): LocationQueryRaw {
    const query: Record<string, string> = {};
    if (filters.value.areas.length) {
      query.a = filters.value.areas.join(',');
    }
    if (filters.value.activities.length) {
      query.act = filters.value.activities.join(',');
    }
    if (filters.value.bbox) {
      query.bbox = filters.value.bbox.join(',');
    }
    if (filters.value.steep) {
      query.steep = '1';
    }
    if (filters.value.sources.length) {
      query.sources = filters.value.sources.join(',');
    }
    if (filters.value.q) {
      query.q = filters.value.q;
    }
    return query;
  }

  return {
    filters,
    items,
    total,
    sources,
    sourceSites,
    loading,
    loadingMore,
    weeks,
    since,
    error,
    visibleItems,
    itemsByDate,
    center,
    sourceIds,
    newIds,
    onlyNew,
    tracks,
    toggleSource,
    load,
    loadMoreWeek,
    loadTrack,
    loadSources,
    fromRouteQuery,
    toRouteQuery,
    recordShown,
    startVisit,
    leave,
  };
});
