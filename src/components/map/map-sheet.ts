// The sheet of the map: what a click, or the page, shows in it, one thing at a time. A document, the card of an overlay
// (a sensitive area, the airspaces, a station, a feature of CampTopo), the tracks under a click ("Tracks here"), or the
// ski routes selected, which are in the Yetix store. It also drops the answers that come too late for a click, places the
// sheet below a low map or at the bottom of a window filled by the map, and closes it: Escape, a click outside it.
import type { Feature } from 'geojson';
import { type Component, computed, markRaw, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';

import type { AirspaceProperties } from './airspaces';
import type { TrackEntry } from './density-overlays';
import type { SheetOwner } from './map-extension';
import { dockedSheetHeight, sheetPlacement } from './sheet-placement';
import { barHeight, followSheet } from './sheet-scroll';

import { useYetixStore } from '@/components/yeti/yetix';
import { useEscapeLayer } from '@/js/composables/escape-layer';
import type { C2cDocument } from '@/js/vue-plugins/document-utils';
import { TABLET_BREAKPOINT } from '@/stores/screen';

export type TrackList = {
  kind: 'tracks';
  entries: TrackEntry[];
  // the airspaces under the same click, listed above the tracks
  airspaces: AirspaceProperties[] | null;
  // only the most recent tracks are listed, and how many there are when the API knows
  truncated: boolean;
  count: { count: number; capped: boolean } | null;
};

export type CardSheet = {
  kind: 'card';
  component: Component;
  props: Record<string, unknown>;
  owner: SheetOwner;
  // closed by the user, it drops what is still asked for a ski route under the same click
  dropsRoutes?: boolean;
  // the areas outlined on the map with it (showProtectionAreas)
  areas?: Feature[];
};

export type MapSheet =
  // `key`: the feature highlighted on the map. `behind`: the list it was opened from, with a way back to it
  { kind: 'document'; document: C2cDocument; key: string | null; behind: TrackList | null } | CardSheet | TrackList;

// a map too low for the sheet (the box of a document page): it hangs below it, over what follows (the elevation
// profile), and the map stays in sight
const BELOW_MAX_HEIGHT = 450;
// just after a tap, the click a phone sends must not follow the links of the sheet, where it now is (ms)
const TAP_GUARD = 500;

export function useMapSheet(options: {
  root: () => HTMLElement | null;
  mapSize: () => { width: number; height: number };
  fullscreen: () => boolean;
  // ski routes can be selected on this map, and are offered by it
  routesSelectable: () => boolean;
  routesOffered: () => boolean;
  // something opens in the sheet
  onOpen: () => void;
}) {
  const state = shallowRef<MapSheet | null>(null);
  const card = computed(() => (state.value?.kind === 'card' ? state.value : null));
  const documentSheet = computed(() => (state.value?.kind === 'document' ? state.value : null));
  // the list on the sheet, or waiting behind the sheet of one of its tracks
  const trackList = computed(() =>
    state.value?.kind === 'tracks' ? state.value : (documentSheet.value?.behind ?? null)
  );

  // --- the ski routes selected (the store, shared by the maps), where the map selects them and shows them ---

  const Yetix = useYetixStore();
  const routes = computed(() =>
    options.routesSelectable() && options.routesOffered() && Yetix.showWinterRoute ? Yetix.winterRoutes : []
  );
  function clearRoutes() {
    if (options.routesSelectable() && Yetix.winterRoutes.length) Yetix.setWinterRoutes([]);
  }
  // what the sheet shows: the ski routes take the place of the rest
  const shown = computed(() => (routes.value.length ? routes.value : state.value));

  // --- the answers which come after their click ---

  // what a click asks and is answered later (the Swiss protection areas, the most recent tracks of a density) is no
  // longer wanted after another click, or once the user opened or closed something else
  let click = new AbortController();
  // the same for the ski routes, which their overlay counts (MapContext.resetCount): kept over the clicks with Shift,
  // which add to the selection
  let selection = 0;
  function newClick({ keepRoutes = false } = {}) {
    click.abort();
    click = new AbortController();
    if (!keepRoutes) selection++;
  }

  // --- open and close ---

  const opening = ref(false);
  let guard: ReturnType<typeof setTimeout> | undefined;
  function guardTap(touch: boolean) {
    clearTimeout(guard);
    opening.value = touch;
    if (touch) guard = setTimeout(() => (opening.value = false), TAP_GUARD);
  }

  let stopFollow: (() => void) | undefined;
  function unfollow() {
    stopFollow?.();
    stopFollow = undefined;
  }
  // below a low map, or at the bottom of a map that goes under the window (or the tab bar of a phone), the sheet may be
  // out of sight: the page follows it as it grows. Nothing moves when it shows whole
  function follow() {
    void nextTick(() => {
      unfollow();
      // docked: in the window already
      if (below.value && docked.value) return;
      const root = options.root();
      const sheet = root?.querySelector<HTMLElement>(
        state.value?.kind === 'tracks' ? '.ol-track-panel' : '.map-document-sheet:not(.ol-track-panel)'
      );
      if (root && sheet) stopFollow = followSheet(sheet, root);
    });
  }

  function show(next: MapSheet, touch: boolean) {
    options.onOpen();
    guardTap(touch);
    state.value = next;
    follow();
  }

  // closes the sheet, when it is of one of these kinds (any without one); the ski routes stay
  function close(...kinds: MapSheet['kind'][]) {
    if (!state.value || (kinds.length && !kinds.includes(state.value.kind))) return;
    unfollow();
    guardTap(false);
    state.value = null;
  }

  // a document asked for by a click: no more answer for what was asked before
  function openDocument(document: C2cDocument, key: string | null, touch: boolean, behind: TrackList | null = null) {
    newClick();
    clearRoutes();
    showDocument(document, key, touch, behind);
  }
  // the same without a click: what is asked for a ski route under the last one still comes
  function showDocument(document: C2cDocument, key: string | null, touch: boolean, behind: TrackList | null = null) {
    show({ kind: 'document', document, key, behind }, touch);
  }

  // a card does not drop the list still looked up for the same click, which lists under it when it comes. The routes
  // selected go, and what is still asked for them
  function openCard(next: Omit<CardSheet, 'kind'>, touch = false) {
    if (routes.value.length) {
      selection++;
      clearRoutes();
    }
    show({ ...next, kind: 'card', component: markRaw(next.component) }, touch);
  }
  // newer data for the card shown: it keeps its place and, just after a tap, its links off
  function updateCard(component: Component, props: Record<string, unknown>) {
    if (card.value) state.value = { ...card.value, component: markRaw(component), props };
  }

  function openTracks(list: Omit<TrackList, 'kind'>, touch: boolean) {
    selection++;
    clearRoutes();
    show({ ...list, kind: 'tracks' }, touch);
  }

  // the list changed where it is, on the sheet or behind it
  function setTrackList(list: TrackList | null) {
    const current = state.value;
    if (current?.kind === 'document') state.value = { ...current, behind: list };
    else if (list) state.value = list;
    else close('tracks');
  }
  function removeAirspaces() {
    if (trackList.value?.airspaces) setTrackList({ ...trackList.value, airspaces: null });
  }
  // the tracks listed are no longer those of the map
  function dropTracks() {
    if (trackList.value) setTrackList(null);
  }

  function back() {
    const list = documentSheet.value?.behind;
    if (!list) return;
    unfollow();
    guardTap(false);
    state.value = list;
  }

  // closed by the user
  function dismiss() {
    const withRoutes = !!routes.value.length;
    newClick({ keepRoutes: !withRoutes && !card.value?.dropsRoutes });
    if (withRoutes) clearRoutes();
    close();
  }

  // a ski route selected takes the place of what else a click opened, or is still asking for
  watch(routes, (selected) => {
    if (!selected.length) return;
    newClick({ keepRoutes: true });
    close();
  });
  // after the one above, which stops following the sheet closed
  watch(
    () => !!routes.value.length,
    (selected) => selected && follow(),
    { flush: 'post' }
  );

  // Escape closes it, or goes back to the "Tracks here" list it was opened from, as a dialog (unless a menu or the layers
  // over it take the key first: escape-layer.ts)
  useEscapeLayer(
    () => !!shown.value,
    () => (documentSheet.value?.behind ? back() : dismiss())
  );
  // below the map, a click anywhere else in the page closes it too (on the map, the clicks of the map do)
  function onOutsideClick(event: MouseEvent) {
    const target = event.target as Node;
    // gone from the page with its own click: a button of a sheet which opens another one. A click of the user is heard here
    // after the page is drawn again
    if (!below.value || !target.isConnected || options.root()?.contains(target)) return;
    dismiss();
  }

  // --- its place ---

  const below = computed(() => {
    const { height } = options.mapSize();
    return !options.fullscreen() && height > 0 && height < BELOW_MAX_HEIGHT;
  });
  // on a page that fills the window (.fills-window, App.vue: /map, the map of a list), nothing scrolls to what is below
  // the map: the sheet is docked at the bottom of the window instead, above the tab bar of a phone
  const docked = ref(false);
  // below the map or docked, the sheet is as wide as it needs, centred on the map as far as the window allows
  const placed = shallowRef<Record<string, string>>();

  function place() {
    const root = options.root();
    if (!root || !shown.value || !below.value) return;
    // the side menu covers the page at its left: the room it leaves is where the page starts
    const pageLeft = window.document.querySelector('.page-content')?.getBoundingClientRect().left ?? 0;
    const mapBox = root.getBoundingClientRect();
    const { left, width } = sheetPlacement(mapBox.left, root.clientWidth, pageLeft, window.innerWidth);
    const style: Record<string, string> = {
      left: `${left}px`,
      right: 'auto',
      width: `${width}px`,
      maxWidth: 'none',
      margin: '0',
    };
    docked.value = !!root.closest(
      window.innerWidth >= TABLET_BREAKPOINT ? '.fills-window, .fills-window-from-tablet' : '.fills-window'
    );
    if (docked.value) {
      const windowBottom = window.innerHeight - barHeight(root, '--c2c-bottom-bar-height');
      style.left = `${mapBox.left + left}px`;
      const height = dockedSheetHeight(
        mapBox.bottom,
        barHeight(root, '--c2c-navbar-height'),
        windowBottom,
        window.innerHeight
      );
      style['--sheet-max-height'] = `${height}px`;
    }
    placed.value = style;
  }
  watch([shown, below, options.mapSize], place, { flush: 'post' });

  onMounted(() => {
    document.addEventListener('click', onOutsideClick);
    window.addEventListener('resize', place);
  });
  onBeforeUnmount(() => {
    document.removeEventListener('click', onOutsideClick);
    window.removeEventListener('resize', place);
    unfollow();
    clearTimeout(guard);
  });

  // what every sheet is given
  const attrs = computed(() => ({
    class: { 'is-below': below.value && !docked.value, 'is-docked': below.value && docked.value },
    style: below.value ? placed.value : undefined,
    opening: opening.value,
  }));

  return {
    attrs,
    card,
    documentSheet,
    trackList,
    routes,
    clearRoutes,
    newClick,
    // what the last click still asks for is no longer wanted
    cancel: () => newClick({ keepRoutes: true }),
    // aborted once what the last click asked is no longer wanted
    signal: () => click.signal,
    resetCount: () => selection,
    openDocument,
    showDocument,
    openCard,
    updateCard,
    openTracks,
    removeAirspaces,
    dropTracks,
    close,
    back,
    dismiss,
  };
}
