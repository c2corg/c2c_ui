import { RouterLinkStub, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';

import OutingEditionView from './OutingEditionView.vue';
import { mountEdition } from './edition-test-utils';
import { setTrackAside } from './utils/prefill-from-query';
import { encodeTrack } from './utils/route-proposals';

import type { C2cDocument } from '@/js/vue-plugins/document-utils';
import { OFFLINE_MODE, type SavedMode } from '@/pwa/offline-store';
import { useOfflineStore } from '@/stores/offline';

const api = vi.hoisted(() => ({ getAll: vi.fn(), suggestRoutes: vi.fn() }));
// the time zone of a track: the real lookup, unless a test holds it
const timeZones = vi.hoisted(() => ({ held: null as null | ((geomDetail: unknown) => Promise<string | null>) }));

vi.mock('./utils/document-edition', async (importOriginal) => {
  const { fakeEdition } = await import('./edition-test-utils');
  return { ...(await importOriginal<object>()), useDocumentEdition: fakeEdition.use };
});
vi.mock('vue-router', () => ({ useRoute: () => ({ query: {} }) }));
vi.mock('@/js/time-zone', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/js/time-zone')>();
  return {
    ...original,
    trackTimeZone: (geomDetail: string | null | undefined) =>
      timeZones.held ? timeZones.held(geomDetail) : original.trackTimeZone(geomDetail),
  };
});
vi.mock('@/js/apis/c2c', () => ({ default: { route: { getAll: api.getAll }, suggestRoutes: api.suggestRoutes } }));

const TRACK = JSON.stringify({
  type: 'LineString',
  coordinates: [
    [763000, 5765000],
    [762000, 5767000],
    [765000, 5769000],
  ],
});

const outing = (geomDetail: string | null): C2cDocument => ({
  geometry: { geom: null, geom_detail: geomDetail },
  associations: { waypoints: [], routes: [] },
  activities: [],
});

const route = (id: number): C2cDocument => ({ document_id: id, type: 'r', activities: ['skitouring'], locales: [] });

// a route of Favourites saved offline
const saved = (doc: C2cDocument) => ({
  type: 'route' as const,
  id: doc.document_id!,
  lang: 'fr',
  data: doc,
  title: '',
  folderId: null,
  mode: OFFLINE_MODE as SavedMode,
  savedAt: 0,
  downloadedAt: 0,
});

describe('OutingEditionView', () => {
  beforeEach(() => {
    api.getAll.mockResolvedValue({ data: { documents: [], total: 0 } });
  });

  afterEach(() => {
    vi.clearAllMocks();
    timeZones.held = null;
  });

  it('opens the general informations and the weather & conditions, the other sections stay closed', async () => {
    const edition = mountEdition(OutingEditionView, 'outing');
    edition.setDocument(outing(null));

    await vi.waitFor(() =>
      expect(edition.wrapper.findAllComponents({ name: 'FormSection' }).length).toBeGreaterThan(2)
    );
    const opened = edition.wrapper
      .findAllComponents({ name: 'FormSection' })
      .filter((section) => section.props('expandedOnLoad'))
      .map((section) => section.props('title'));
    expect(opened).toEqual(['General information', 'Weather & conditions']);
  });

  it('links avalanche reports for natural or accidental avalanches in the interface language', async () => {
    const edition = mountEdition(OutingEditionView, 'outing');
    const document = outing(null);
    edition.setDocument(document);
    const reportLink = () =>
      edition.wrapper.findAll('a').find((link) => link.text().trim() === 'Add an avalanche report');
    const homeLink = () => edition.wrapper.findAll('a').find((link) => link.text().trim() === 'data-avalanche.org');

    expect(reportLink()).toBeUndefined();
    expect(homeLink()).toBeUndefined();

    edition.document().avalanche_signs = ['natural_avalanche'];
    await vi.waitFor(() =>
      expect(reportLink()?.attributes('href')).toBe('https://www.data-avalanche.org/ReportAnAvalanche?lang=fr')
    );
    expect(homeLink()?.attributes('href')).toBe('https://www.data-avalanche.org/?lang=fr');
    expect(reportLink()?.classes()).not.toContain('external-link');
    expect(homeLink()?.classes()).toContain('external-link');
    const description = edition.wrapper
      .findAll('.avalanche-suggestions li')
      .find((li) => li.text().includes('dedicated'));
    // one sentence, the links in it
    expect(description?.text()).toBe(
      'Add an avalanche report on data-avalanche.org, an association dedicated to improving and sharing knowledge about avalanches.'
    );

    edition.document().avalanche_signs = ['danger_sign', 'accidental_avalanche'];
    edition.language.current = 'it';
    await vi.waitFor(() =>
      expect(reportLink()?.attributes('href')).toBe('https://www.data-avalanche.org/ReportAnAvalanche?lang=it')
    );
    expect(homeLink()?.attributes('href')).toBe('https://www.data-avalanche.org/?lang=it');

    edition.language.current = 'de';
    await vi.waitFor(() =>
      expect(reportLink()?.attributes('href')).toBe('https://www.data-avalanche.org/ReportAnAvalanche?lang=en')
    );
    expect(homeLink()?.attributes('href')).toBe('https://www.data-avalanche.org/?lang=en');

    edition.document().avalanche_signs = ['danger_sign'];
    await vi.waitFor(() => {
      expect(reportLink()).toBeUndefined();
      expect(homeLink()).toBeUndefined();
    });
  });

  it('suggests a report in the SERAC database for an avalanche triggered during the outing', async () => {
    const edition = mountEdition(OutingEditionView, 'outing');
    edition.setDocument(outing(null));
    const seracLinks = () =>
      edition.wrapper
        .findAllComponents(RouterLinkStub)
        .filter((link) => ['xreport-add', 'serac'].includes((link.props('to') as { name: string }).name));
    const intro = () => edition.wrapper.find('.avalanche-suggestions p').text();
    const itemCount = () => edition.wrapper.findAll('.avalanche-suggestions li').length;
    const suggestion = () =>
      edition.wrapper.findAll('.avalanche-suggestions li').find((li) => li.text().includes('SERAC database'));

    expect(suggestion()).toBeUndefined();

    edition.document().avalanche_signs = ['natural_avalanche'];
    // the data-avalanche.org suggestion, found by its description
    const dataAvalanche = (text: string) => text.includes('dedicated to improving and sharing knowledge');
    await vi.waitFor(() => expect(dataAvalanche(edition.wrapper.text())).toBe(true));
    expect(suggestion()).toBeUndefined();
    // a single suggestion, still under the introduction
    expect(intro()).toBe('In addition to your outing report, you can:');
    expect(itemCount()).toBe(1);

    edition.document().avalanche_signs = ['danger_sign', 'accidental_avalanche'];
    await vi.waitFor(() => expect(suggestion()).toBeDefined());
    expect(seracLinks().map((link) => link.props('to'))).toEqual([
      { name: 'xreport-add', params: { lang: 'fr' } },
      { name: 'serac' },
    ]);
    expect(seracLinks().map((link) => link.attributes('target'))).toEqual(['_blank', '_blank']);
    // before the data-avalanche.org suggestion
    const items = edition.wrapper.findAll('.avalanche-suggestions li').map((li) => li.text());
    expect(items).toHaveLength(2);
    expect(items.findIndex((text) => text.includes('SERAC database'))).toBeLessThan(items.findIndex(dataAvalanche));

    edition.document().avalanche_signs = [];
    await vi.waitFor(() => expect(edition.wrapper.find('.avalanche-suggestions').exists()).toBe(false));
  });

  it('lists the routes the track followed, 10 first, then more on demand', async () => {
    const suggested = Array.from({ length: 25 }, (_, i) => route(i + 1));
    api.suggestRoutes.mockResolvedValue({ data: { documents: suggested, total: 25 } });
    const errors: unknown[] = [];
    const edition = mountEdition(OutingEditionView, 'outing', errors);

    // the outing gets a track: the routes it followed are asked for once
    edition.setDocument(outing(null));
    await vi.waitFor(() => expect(edition.fitMapToDocuments).not.toHaveBeenCalled());
    edition.document().geometry!.geom_detail = TRACK;
    await vi.waitFor(() => expect(api.suggestRoutes).toHaveBeenCalledOnce());
    expect(api.suggestRoutes).toHaveBeenCalledWith(encodeTrack(TRACK), { limit: 100 });

    const button = () => edition.wrapper.findAll('button').find((b) => b.text().startsWith('Show more routes'));
    await vi.waitFor(() => expect(button()?.text()).toBe('Show more routes (15)'));
    await button()!.trigger('click');
    expect(button()).toBeUndefined();
    expect(errors).toEqual([]);
  });

  it('lists the routes saved offline until the outing has a track, unless the network is gone', async () => {
    api.suggestRoutes.mockResolvedValue({ data: { documents: [], total: 0 } });
    const edition = mountEdition(OutingEditionView, 'outing');
    const offline = useOfflineStore();
    offline.online = true;
    offline.savedDocs = [saved(route(7))];
    const savedOffline = () =>
      edition.wrapper.findAll('label').some((l) => l.text().includes('My routes saved offline'));

    edition.setDocument(outing(null));
    await vi.waitFor(() => expect(savedOffline()).toBe(true));

    // the routes the track followed are proposed: those of Favourites would be noise above them
    edition.document().geometry!.geom_detail = TRACK;
    await vi.waitFor(() => expect(savedOffline()).toBe(false));

    // without a network nothing is proposed: they are the only routes at hand
    offline.online = false;
    await vi.waitFor(() => expect(savedOffline()).toBe(true));
  });

  describe('many routes saved offline', () => {
    // a route at [x, x], titled by its id (see mountEdition())
    const at = (id: number, x: number, activities = ['skitouring']): C2cDocument => ({
      ...route(id),
      activities,
      geometry: { geom: JSON.stringify({ type: 'Point', coordinates: [x, x] }) },
    });
    const open = async (routes: C2cDocument[], doc = outing(null)) => {
      const edition = mountEdition(OutingEditionView, 'outing');
      const offline = useOfflineStore();
      offline.online = true;
      offline.savedDocs = routes.map(saved);
      edition.setDocument(doc);
      await vi.waitFor(() => expect(edition.wrapper.find('.field.box').exists()).toBe(true));
      return edition;
    };
    const box = (edition: ReturnType<typeof mountEdition>) => edition.wrapper.find('.field.box');
    const listed = (edition: ReturnType<typeof mountEdition>) => box(edition).findAll('document-title-stub').length;
    const filter = (edition: ReturnType<typeof mountEdition>) =>
      box(edition)
        .findAllComponents({ name: 'InputCheckbox' })
        .find((checkbox: VueWrapper) => checkbox.text().includes('Filter by activity, map and name'));
    const button = (edition: ReturnType<typeof mountEdition>) =>
      box(edition)
        .findAll('button')
        .find((b) => b.text().startsWith('Show more routes'));
    const toggleFilter = async (edition: ReturnType<typeof mountEdition>, on: boolean) => {
      filter(edition)!.vm.$emit('update:modelValue', on);
      await nextTick();
    };

    it('lists 5 first, then more on demand, short again when the filter is toggled', async () => {
      const edition = await open(Array.from({ length: 30 }, (_, i) => route(i + 1)));

      expect(listed(edition)).toBe(5);
      expect(button(edition)!.text()).toBe('Show more routes (25)');
      await button(edition)!.trigger('click');
      expect(listed(edition)).toBe(25);
      expect(button(edition)!.text()).toBe('Show more routes (5)');
      await button(edition)!.trigger('click');
      expect(listed(edition)).toBe(30);
      expect(button(edition)).toBeUndefined();

      await toggleFilter(edition, true);
      expect(listed(edition)).toBe(5);
    });

    it('offers the filter above 5 routes only', async () => {
      const edition = await open(Array.from({ length: 5 }, (_, i) => route(i + 1)));
      expect(listed(edition)).toBe(5);
      expect(filter(edition)).toBeUndefined();
      expect(button(edition)).toBeUndefined();

      useOfflineStore().savedDocs.push(saved(route(6)));
      await nextTick();
      expect(filter(edition)).toBeDefined();
    });

    it('filters on the activities of the outing, the map and the name typed', async () => {
      const routes = [
        at(11, 100),
        at(12, 100, ['hiking']),
        at(13, 900),
        { ...route(14), geometry: { geom: null } },
        at(21, 100),
        at(22, 100),
      ];
      const edition = await open(routes);
      const count = async (expected: number) => {
        await nextTick();
        expect(listed(edition)).toBe(expected);
      };
      await toggleFilter(edition, true);
      // nothing to filter on yet
      await button(edition)!.trigger('click');
      await count(6);

      edition.document().activities = ['skitouring'];
      await count(5);

      // without a readable point, the route is kept
      edition.wrapper.findComponent({ name: 'MapInputRow' }).vm.$emit('move', [0, 0, 500, 500]);
      await count(4);

      await edition.wrapper.find('input.input[placeholder="Name"]').setValue('1');
      await count(3);

      await edition.wrapper.find('input.input[placeholder="Name"]').setValue('nowhere');
      await count(0);
      expect(box(edition).text()).toContain('No result found');
      expect(filter(edition)).toBeDefined();

      await toggleFilter(edition, false);
      await count(5);
      expect(box(edition).text()).not.toContain('No result found');
    });

    it('heads the list of the routes on the map when there are routes saved offline', async () => {
      const doc = outing(null);
      doc.associations!.routes!.push(route(1));
      const edition = mountEdition(OutingEditionView, 'outing');
      useOfflineStore().online = true;
      edition.setDocument(doc);
      const heading = () => edition.wrapper.findAll('label').some((l) => l.text().includes('Routes on the map'));
      await vi.waitFor(() => expect(edition.wrapper.findAll('document-title-stub')).toHaveLength(1));
      expect(heading()).toBe(false);

      useOfflineStore().savedDocs = [saved(route(7))];
      await nextTick();
      expect(heading()).toBe(true);
    });
  });

  it('fills from all the linked routes, again on each link or unlink, never over what the user entered', async () => {
    api.suggestRoutes.mockResolvedValue({ data: { documents: [], total: 0 } });
    const edition = mountEdition(OutingEditionView, 'outing');
    const offline = useOfflineStore();
    offline.online = true;
    offline.savedDocs = [
      saved({ ...route(7), height_diff_up: 1500, elevation_max: 3000, geometry: { geom: 'seven' } }),
      saved({ ...route(8), height_diff_up: 1800, elevation_max: 2800, geometry: { geom: 'eight' } }),
    ];
    edition.setDocument({ ...outing(null), locales: [{ lang: 'fr', title: '' }] } as C2cDocument);
    const checkboxes = () =>
      edition.wrapper
        .findAll('.field')
        .find((field) => field.text().includes('My routes saved offline'))
        ?.findAllComponents({ name: 'InputCheckbox' }) ?? [];
    await vi.waitFor(() => expect(checkboxes().length).toBe(2));
    edition.hooks().afterLoad!();
    const doc = edition.document();
    const filled = () => [doc.height_diff_up, doc.elevation_max, doc.locales![0].title, doc.geometry!.geom];

    checkboxes()[0].vm.$emit('update:model-value', true);
    await vi.waitFor(() => expect(filled()).toEqual([1500, 3000, '7', 'seven']));
    checkboxes()[1].vm.$emit('update:model-value', true);
    expect(filled()).toEqual([1800, 3000, '7', 'seven']);
    doc.height_diff_up = 2000;

    checkboxes()[0].vm.$emit('update:model-value', false);
    expect(filled()).toEqual([2000, 2800, '8', 'eight']);
    checkboxes()[1].vm.$emit('update:model-value', false);
    expect(filled()).toEqual([2000, null, null, null]);
  });

  describe('filled by a track', () => {
    const activity = {
      id: 1,
      date: '2026-10-29T08:00:00Z',
      duration: 30 * 3600,
      length: 12345.6,
      heightDiffUp: 900.4,
      c2cActivities: ['skitouring'],
    };
    const mapRow = (edition: ReturnType<typeof mountEdition>) => edition.wrapper.findComponent({ name: 'MapInputRow' });
    // given: the fields given in the url of the form
    const open = async (doc: C2cDocument, given: string[] = []) => {
      api.suggestRoutes.mockResolvedValue({ data: { documents: [], total: 0 } });
      const edition = mountEdition(OutingEditionView, 'outing');
      edition.setDocument(doc, given);
      await vi.waitFor(() => expect(mapRow(edition).exists()).toBe(true));
      edition.hooks().afterLoad!();
      return edition;
    };
    // a whole new track read by the map
    const readTrack = async (edition: ReturnType<typeof mountEdition>, geom: string, track: object) => {
      edition.document().geometry!.geom_detail = geom;
      mapRow(edition).vm.$emit('track', { activity: null, ...track });
      // the time zone of the track is looked up first
      await vi.dynamicImportSettled();
      await new Promise((resolve) => setTimeout(resolve));
    };
    const filled = (doc: C2cDocument) => ({
      date_start: doc.date_start,
      date_end: doc.date_end,
      length_total: doc.length_total,
      height_diff_up: doc.height_diff_up,
      activities: doc.activities,
    });

    it('fills the days, figures and activities of a tracker activity', async () => {
      const edition = await open(outing(null));

      await readTrack(edition, TRACK, { activity });

      expect(filled(edition.document())).toEqual({
        date_start: '2026-10-29',
        date_end: '2026-10-30',
        length_total: 12346,
        height_diff_up: 900,
        activities: ['skitouring'],
      });
      await vi.waitFor(() => expect(api.suggestRoutes).toHaveBeenCalledOnce());
    });

    it('fills the days from the times of a GPS file, and its figures from its points', async () => {
      const edition = await open(outing(null));

      await readTrack(edition, TRACK, {
        start: Date.parse('2026-10-29T08:00:00Z'),
        end: Date.parse('2026-10-29T15:00:00Z'),
      });

      const doc = edition.document();
      expect([doc.date_start, doc.date_end]).toEqual(['2026-10-29', '2026-10-29']);
      // the points of TRACK have no elevation: no gain
      expect(doc.length_total).toBeGreaterThan(0);
      expect(doc.height_diff_up).toBeNull();
      expect(doc.activities).toEqual([]);
      await vi.waitFor(() => expect(api.suggestRoutes).toHaveBeenCalledOnce());
    });

    it('never replaces what the user entered', async () => {
      const edition = await open(outing(null));
      Object.assign(edition.document(), {
        date_start: '2026-10-01',
        date_end: '2026-10-01',
        height_diff_up: 500,
        activities: ['hiking'],
      });

      await readTrack(edition, TRACK, { activity });

      expect(filled(edition.document())).toEqual({
        date_start: '2026-10-01',
        date_end: '2026-10-01',
        length_total: 12346,
        height_diff_up: 500,
        activities: ['hiking'],
      });
      await vi.waitFor(() => expect(api.suggestRoutes).toHaveBeenCalledOnce());
    });

    it('never replaces what the url of the form gave, nor do the routes', async () => {
      const doc = outing(null);
      doc.associations!.routes!.push({ ...route(1), height_diff_up: 1000 });
      const edition = await open({ ...doc, date_start: '2026-11-26', height_diff_up: 1200 }, [
        'date_start',
        'height_diff_up',
      ]);
      expect(edition.document().height_diff_up).toBe(1200);

      await readTrack(edition, TRACK, { activity });

      expect(filled(edition.document())).toEqual({
        date_start: '2026-11-26',
        date_end: '2026-11-26',
        length_total: 12346,
        height_diff_up: 1200,
        activities: ['skitouring'],
      });
    });

    it('replaces what the links that opened the form or the routes gave, which comes back without the track', async () => {
      // opened from a route, with an activity: the route fills the elevation gain, not over the activity of the link
      const doc = outing(null);
      doc.associations!.routes!.push({ ...route(1), height_diff_up: 1000 });
      const edition = await open({ ...doc, activities: ['snowshoeing'] });
      expect(edition.document().height_diff_up).toBe(1000);
      expect(edition.document().activities).toEqual(['snowshoeing']);

      await readTrack(edition, TRACK, { activity });
      expect(edition.document().height_diff_up).toBe(900);
      expect(edition.document().activities).toEqual(['skitouring']);
      await nextTick();

      edition.document().geometry!.geom_detail = null;
      await vi.waitFor(() => expect(edition.document().height_diff_up).toBe(1000));
      expect(edition.document().activities).toEqual(['snowshoeing']);
      expect(edition.document().date_start).toBeUndefined();
    });

    it('fills nothing from the routes when a draft without track opens', async () => {
      const doc = outing(null);
      doc.associations!.routes!.push({ ...route(1), ski_rating: '3.2', height_diff_up: 1000 });
      api.suggestRoutes.mockResolvedValue({ data: { documents: [], total: 0 } });
      const edition = mountEdition(OutingEditionView, 'outing');
      // a draft: afterLoad() at once, the routes do not fill it
      edition.draftId.value = 'draft';
      edition.setDocument({ ...doc, activities: ['skitouring'], locales: [{ lang: 'fr', title: '' }] });
      edition.hooks().afterLoad!();
      await nextTick();
      await nextTick();

      const loaded = edition.document();
      expect([loaded.ski_rating, loaded.height_diff_up, loaded.locales![0].title]).toEqual([undefined, undefined, '']);
    });

    it('fills from the route of the page a draft without route is continued from', async () => {
      const doc = outing(null);
      doc.associations!.routes!.push({ ...route(1), ski_rating: '3.2', height_diff_up: 1000 });
      api.suggestRoutes.mockResolvedValue({ data: { documents: [], total: 0 } });
      const edition = mountEdition(OutingEditionView, 'outing');
      // the draft got the route of the page in loadDraft()
      edition.draftId.value = 'draft';
      edition.routeAddedToDraft.value = true;
      edition.setDocument({ ...doc, activities: ['skitouring'], locales: [{ lang: 'fr', title: '' }] });
      edition.hooks().afterLoad!();

      const loaded = edition.document();
      expect([loaded.ski_rating, loaded.height_diff_up, loaded.locales![0].title]).toEqual(['3.2', 1000, '1']);
    });

    it('fills from the routes the figures of the activities of the track, then of those the user chooses', async () => {
      // a ski touring route, a tracker activity recorded as a hike
      const doc = outing(null);
      doc.associations!.routes!.push({ ...route(1), ski_rating: '3.2', labande_global_rating: 'AD' });
      const edition = await open({ ...doc, locales: [{ lang: 'fr', title: '' }] } as C2cDocument);
      const ratings = () => [edition.document().ski_rating, edition.document().labande_global_rating];
      expect(edition.document().activities).toEqual(['skitouring']);
      expect(ratings()).toEqual(['3.2', 'AD']);

      await readTrack(edition, TRACK, { activity: { ...activity, c2cActivities: ['hiking'] } });
      expect(edition.document().activities).toEqual(['hiking']);
      // hidden for a hike, they would be stored and found by the searches
      await vi.waitFor(() => expect(ratings()).toEqual([null, null]));

      edition.document().activities = ['skitouring'];
      await vi.waitFor(() => expect(ratings()).toEqual(['3.2', 'AD']));

      // the last activity unchecked: the routes do not check it again, the user is choosing another; meanwhile no
      // figure, hidden without any activity
      edition.document().activities = [];
      await vi.waitFor(() => expect(ratings()).toEqual([null, null]));
      expect(edition.document().activities).toEqual([]);
      // the title of the route stays
      expect(edition.document().locales![0].title).toBe('1');

      edition.document().activities = ['skitouring'];
      await vi.waitFor(() => expect(ratings()).toEqual(['3.2', 'AD']));
    });

    it('fills nothing from the routes when a draft opens, only when its activities change', async () => {
      const doc = outing(TRACK);
      doc.associations!.routes!.push({ ...route(1), ski_rating: '3.2', height_diff_up: 1000 });
      api.suggestRoutes.mockResolvedValue({ data: { documents: [], total: 0 } });
      const edition = mountEdition(OutingEditionView, 'outing');
      // a draft: afterLoad() at once, the routes do not fill it
      edition.draftId.value = 'draft';
      edition.setDocument({ ...doc, activities: ['skitouring'], locales: [{ lang: 'fr', title: 'Mine' }] });
      edition.hooks().afterLoad!();
      await nextTick();
      await nextTick();
      expect([edition.document().ski_rating, edition.document().height_diff_up]).toEqual([undefined, undefined]);

      edition.document().activities = ['skitouring', 'snowshoeing'];
      await vi.waitFor(() => expect(edition.document().height_diff_up).toBe(1000));
      expect(edition.document().locales![0].title).toBe('Mine');
    });

    it('keeps the values of a copy restored, even those the routes filled the same', async () => {
      // opened from a ski touring route; the copy of an earlier visit, a hike with that rating entered
      const doc = outing(null);
      doc.associations!.routes!.push({ ...route(1), ski_rating: '3.2' });
      const edition = await open(doc);
      expect(edition.document().ski_rating).toBe('3.2');

      Object.assign(edition.document(), { activities: ['hiking'], ski_rating: '3.2' });
      edition.hooks().afterRestore!();
      await nextTick();
      await nextTick();
      expect(edition.document().ski_rating).toBe('3.2');

      // the activities changed afterwards: the routes still fill what is empty
      edition.document().ski_rating = null;
      edition.document().activities = ['skitouring'];
      await vi.waitFor(() => expect(edition.document().ski_rating).toBe('3.2'));
    });

    it('gives back what a track filled when another replaces it, but not what the user changed since', async () => {
      const edition = await open(outing(null));
      await readTrack(edition, TRACK, { activity });
      edition.document().height_diff_up = 950;

      // a GPS file without times nor elevations
      const replacing = TRACK.replace('763000', '764000');
      await readTrack(edition, replacing, {});

      const doc = edition.document();
      expect([doc.date_start, doc.date_end]).toEqual([undefined, undefined]);
      expect(doc.height_diff_up).toBe(950);
      expect(doc.activities).toEqual([]);
      expect(doc.length_total).not.toBe(12346);
      // the routes of the last track asked for: nothing left running for the next test. The suggestions wait for a
      // pause, but on a slow machine the first track may get its own request before the second one replaces it
      await vi.waitFor(() =>
        expect(api.suggestRoutes).toHaveBeenLastCalledWith(encodeTrack(replacing), { limit: 100 })
      );
    });

    it('still fills from the tracker activity when its elevations are corrected meanwhile', async () => {
      const edition = await open(outing(null));
      const corrected = TRACK.replace('[763000,5765000]', '[763000,5765000,1500]');
      edition.document().geometry!.geom_detail = TRACK;
      mapRow(edition).vm.$emit('track', { activity });
      // corrected while the time zone of the track is looked up
      edition.document().geometry!.geom_detail = corrected;
      mapRow(edition).vm.$emit('elevation', { from: TRACK, to: corrected });
      await vi.dynamicImportSettled();
      await new Promise((resolve) => setTimeout(resolve));

      expect(filled(edition.document())).toMatchObject({ date_start: '2026-10-29', activities: ['skitouring'] });
      const picker = edition.wrapper.findComponent({ name: 'OutingTracePicker' });
      await vi.waitFor(() => expect(picker.props('pickedId')).toBe(1));
    });

    it('still fills after several corrections meanwhile, the last one changing nothing; not after another track', async () => {
      const edition = await open(outing(null));
      const once = TRACK.replace('[763000,5765000]', '[763000,5765000,1500]');
      const twice = TRACK.replace('[763000,5765000]', '[763000,5765000,1510]');
      edition.document().geometry!.geom_detail = TRACK;
      mapRow(edition).vm.$emit('track', { activity });
      for (const [from, to] of [
        [TRACK, once],
        [once, twice],
        [twice, twice],
      ]) {
        edition.document().geometry!.geom_detail = to;
        mapRow(edition).vm.$emit('elevation', { from, to });
      }
      await vi.dynamicImportSettled();
      await new Promise((resolve) => setTimeout(resolve));
      expect(filled(edition.document())).toMatchObject({ date_start: '2026-10-29', activities: ['skitouring'] });

      // another outing: a track replaced meanwhile cancels its filling
      const other = await open(outing(null));
      other.document().geometry!.geom_detail = TRACK;
      mapRow(other).vm.$emit('track', { activity });
      mapRow(other).vm.$emit('elevation', { from: TRACK, to: once });
      other.document().geometry!.geom_detail = TRACK.replace('763000', '764000');
      await vi.dynamicImportSettled();
      await new Promise((resolve) => setTimeout(resolve));
      expect(filled(other.document()).activities).toEqual([]);
    });

    it('fills from the last track read, even one with the same points read meanwhile', async () => {
      const edition = await open(outing(null));
      // the time zone of the first track comes last
      const lookups: ((zone: string) => void)[] = [];
      timeZones.held = () => new Promise((resolve) => lookups.push(resolve));
      edition.document().geometry!.geom_detail = TRACK;
      mapRow(edition).vm.$emit('track', { activity });
      // the same points, from a GPS file this time, read while the time zone of the first one is looked up
      mapRow(edition).vm.$emit('track', { activity: null });
      await vi.waitFor(() => expect(lookups).toHaveLength(2));
      lookups[1]('Europe/Paris');
      await new Promise((resolve) => setTimeout(resolve));
      lookups[0]('Europe/Paris');
      await new Promise((resolve) => setTimeout(resolve));

      // the GPS file has no times and no activity: nothing of the tracker activity
      expect(filled(edition.document())).toMatchObject({ date_start: undefined, activities: [] });
    });

    it('reads the trace picked in the tracker activities through the map', async () => {
      const edition = await open(outing(null));
      const picker = () => edition.wrapper.findComponent({ name: 'OutingTracePicker' });
      await vi.waitFor(() => expect(picker().exists()).toBe(true));

      picker().vm.$emit('pick', { activity, geometry: { type: 'LineString' } });

      expect(edition.setGeometry).toHaveBeenCalledWith({ geojson: { type: 'LineString' }, activity });
      // an older activity, or a GPS file: the window of the map
      picker().vm.$emit('more');
      expect(edition.openGPSModal).toHaveBeenCalledOnce();
    });
  });

  describe('opened from a link', () => {
    afterEach(() => {
      window.history.replaceState(null, '', '/');
      window.sessionStorage.clear();
    });

    it('makes a one-day outing of a day given alone', async () => {
      const edition = mountEdition(OutingEditionView, 'outing');
      edition.setDocument({ ...outing(null), date_start: '2026-11-26' });
      edition.hooks().afterLoad!();

      expect(edition.document().date_end).toBe('2026-11-26');
      await vi.waitFor(() => expect(edition.wrapper.findComponent({ name: 'MapInputRow' }).exists()).toBe(true));
      expect(edition.setGeometry).not.toHaveBeenCalled();
    });

    it('keeps the two days given', () => {
      const edition = mountEdition(OutingEditionView, 'outing');
      edition.setDocument({ ...outing(null), date_start: '2026-11-26', date_end: '2026-11-28' });
      edition.hooks().afterLoad!();

      expect(edition.document().date_end).toBe('2026-11-28');
    });

    it('reads the track of the fragment as a GPS file, as it is in the address bar', async () => {
      const gpx = '<gpx><name>Col &amp; pointe</name><time>2026-10-24T09:00:00+02:00</time></gpx>';
      window.history.replaceState(null, '', `/outings/add/fr#geom=${encodeURIComponent(gpx)}`);
      const edition = mountEdition(OutingEditionView, 'outing');
      edition.setDocument(outing(null));
      edition.hooks().afterLoad!();

      await vi.waitFor(() => expect(edition.setGeometry).toHaveBeenCalledWith({ text: gpx }));
    });

    it('reads the track set aside while the user signed in', async () => {
      const gpx = '<gpx><name>Col &amp; pointe</name></gpx>';
      const redirect = setTrackAside(`/outings/add/fr?date_start=2026-10-24#geom=${encodeURIComponent(gpx)}`);
      window.history.replaceState(null, '', redirect);
      const edition = mountEdition(OutingEditionView, 'outing');
      edition.setDocument(outing(null));
      edition.hooks().afterLoad!();

      await vi.waitFor(() => expect(edition.setGeometry).toHaveBeenCalledWith({ text: gpx }));
    });

    it('forgets a track set aside for another form when the url gives its own', async () => {
      const redirect = setTrackAside(`/outings/add/fr#geom=${encodeURIComponent('<gpx><name>A</name></gpx>')}`);
      const gpx = '<gpx><name>B</name></gpx>';
      window.history.replaceState(null, '', `/outings/add/fr#geom=${encodeURIComponent(gpx)}`);
      const edition = mountEdition(OutingEditionView, 'outing');
      edition.setDocument(outing(null));
      edition.hooks().afterLoad!();

      await vi.waitFor(() => expect(edition.setGeometry).toHaveBeenCalledWith({ text: gpx }));
      expect(window.sessionStorage.length).toBe(0);
      expect(redirect).toMatch(/#track=\w+$/);
    });

    it('does not give that track to a new outing started otherwise, the sign-in abandoned', async () => {
      setTrackAside(`/outings/add/fr#geom=${encodeURIComponent('<gpx></gpx>')}`);
      window.history.replaceState(null, '', '/outings/add/fr');
      const edition = mountEdition(OutingEditionView, 'outing');
      edition.setDocument(outing(null));
      edition.hooks().afterLoad!();

      await vi.waitFor(() => expect(edition.wrapper.findComponent({ name: 'MapInputRow' }).exists()).toBe(true));
      expect(edition.setGeometry).not.toHaveBeenCalled();
      expect(window.sessionStorage.length).toBe(0);
    });
  });

  it('does not draw the proposed routes on the map', async () => {
    api.suggestRoutes.mockResolvedValue({ data: { documents: [route(1)], total: 1 } });
    const edition = mountEdition(OutingEditionView, 'outing');
    edition.setDocument(outing(TRACK));
    await vi.waitFor(() => expect(api.suggestRoutes).toHaveBeenCalledOnce());

    // the map input gets the outing only
    const map = edition.wrapper.find('.field[document]');
    expect(map.exists()).toBe(true);
    expect(map.attributes()).not.toHaveProperty('documents');
  });
});
