// The Missing links tab of the moderation page: the suggested internal links, applied, corrected or dismissed
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';

import LinkSuggestionBox from './LinkSuggestionBox.vue';
import LinkSuggestionCorrect from './LinkSuggestionCorrect.vue';
import LinkSuggestionQuality from './LinkSuggestionQuality.vue';
import LinkSuggestions from './LinkSuggestions.vue';

import DiffLink from '@/components/generics/links/DiffLink.vue';
import { ApiData } from '@/js/apis/BaseApi';
import type { LinkSuggestion, LinkSuggestionNameAction, SuggestedLocale } from '@/js/apis/c2c/schemas';
import { fakeGettext, fakeNgettext } from '@/js/gettext-test-utils';
import documentUtils from '@/js/vue-plugins/document-utils';

const api = vi.hoisted(() => ({
  getLinkSuggestions: vi.fn(),
  getLinkSuggestionRules: vi.fn(),
  getLinkSuggestionStats: vi.fn(),
  setLinkSuggestionName: vi.fn(),
  getDocumentLinkSuggestions: vi.fn(),
  applyLinkSuggestions: vi.fn(),
  dismissLinkSuggestion: vi.fn(),
  undoLinkSuggestion: vi.fn(),
}));

vi.mock('@/js/apis/c2c', () => ({ default: { moderator: api } }));

const answer = (data: unknown) => new ApiData(Promise.resolve({ data } as never));
const failure = (status: number) => new ApiData(Promise.reject({ response: { status } }));

// a request still running
const pending = () => new ApiData(new Promise<never>(() => undefined));

const Empty = { template: '<div />' };

const galise = { document_id: 7, document_type: 'w', title: 'Pointe de la Galise', title_prefix: null, areas: [] };
const carro = { document_id: 8, document_type: 'w', title: 'Refuge du Carro', title_prefix: null };

const TEXT =
  'Intro.\n\nUne longue approche par la forêt et les alpages, puis le vallon. Monter à la Galise par le col, ' +
  'puis la Galise encore, et redescendre par le même itinéraire sans aucune difficulté.\n\nFin.';
const AT = TEXT.indexOf('Galise');
const AGAIN = TEXT.lastIndexOf('Galise');

// as the API cuts it: 60 characters on each side, the cut ends marked
const apiExcerpt = (start: number, end: number) => {
  const before = Math.max(0, start - 60);
  const after = Math.min(TEXT.length, end + 60);
  return (before ? '…' : '') + TEXT.slice(before, after).replace(/\n/g, ' ') + (after < TEXT.length ? '…' : '');
};

const suggestion = (id: number, extra: Partial<LinkSuggestion> = {}): LinkSuggestion => ({
  id,
  action: 'add',
  field: 'description',
  start: AT,
  end: AT + 6,
  matched: 'Galise',
  key: 'galise',
  rule: 'assoc_full',
  level: 'high',
  associated: true,
  distance_km: null,
  capitalized: true,
  main: true,
  links: [],
  target: galise,
  current_target: null,
  stale: false,
  excerpt: apiExcerpt(AT, AT + 6),
  ...extra,
});

const locale = (extra: Partial<SuggestedLocale> = {}): SuggestedLocale => ({
  document: {
    document_id: 1,
    document_type: 'r',
    title: 'Face N',
    title_prefix: 'Galise',
    areas: [{ document_id: 50, area_type: 'range', title: 'Vanoise' }],
  },
  lang: 'fr',
  version: 3,
  suggestions: [suggestion(11)],
  ...extra,
});

let router: Router;

beforeEach(async () => {
  vi.clearAllMocks();
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: Empty },
      { path: '/routes/:id/:lang?', name: 'route', component: Empty },
      { path: '/routes/edit/:id/:lang', name: 'route-edit', component: Empty },
      { path: '/routes/diff/:id/:lang/:versionFrom/:versionTo', name: 'route-diff', component: Empty },
      { path: '/routes/history/:id/:lang', name: 'route-history', component: Empty },
      { path: '/waypoints/:id/:lang?', name: 'waypoint', component: Empty },
    ],
  });
  await router.push('/');
  api.getLinkSuggestionRules.mockReturnValue(answer({ rules: [{ rule: 'assoc_full', open: { high: 3, check: 1 } }] }));
  api.getDocumentLinkSuggestions.mockReturnValue(
    answer({
      document: galise,
      locales: [{ lang: 'fr', version: 3, fields: { summary: null, description: TEXT }, suggestions: [] }],
    })
  );
});

const ModalCardStub = {
  emits: ['hide'],
  setup(_: unknown, { expose, emit }: { expose: (exposed: object) => void; emit: (event: 'hide') => void }) {
    expose({ show: vi.fn(), hide: () => emit('hide') });
  },
  template: '<div class="modal-card-stub"><slot /><slot name="footer" /></div>',
};

const global = () => ({
  plugins: [router, documentUtils],
  components: { DiffLink },
  stubs: {
    FaIcon: true,
    IconDocument: true,
    IconWaypointType: true,
    ModalCard: ModalCardStub,
    InputDocument: { name: 'InputDocument', emits: ['add'], template: '<input class="input-document" />' },
  },
  directives: { translate: {} },
  config: {
    globalProperties: {
      $gettext: fakeGettext,
      $ngettext: fakeNgettext,
      $dateUtils: { toLocalizedString: (date: string) => date },
    } as never,
  },
});

/** Save the changes marked in a box */
const save = async (wrapper: VueWrapper) => {
  await wrapper.find('.save-bar .button.is-primary').trigger('click');
};

/** Mark the first suggestion to apply, and save it */
const applyFirst = async (wrapper: VueWrapper) => {
  await wrapper.find('.suggestion-line .button.is-primary').trigger('click');
  await save(wrapper);
};

/** A box of the list, opened: it starts closed */
const opened = async <T extends VueWrapper>(wrapper: T) => {
  await wrapper.find('.box-toggle').trigger('click');
  return wrapper;
};

describe('LinkSuggestions', () => {
  it('counts the suggestions of the level chosen only', async () => {
    api.getLinkSuggestions.mockReturnValue(answer({ total: 3, counts: { high: 5, check: 4 }, locales: [locale()] }));
    const wrapper = mount(LinkSuggestions, { global: global() });
    await flushPromises();
    // every level by default
    const summary = () => wrapper.find('p.is-size-7').text().replace(/\s+/g, ' ');
    expect(summary()).toBe('Texts found: 3 · Suggestions: high 5 · to check 4');

    // high chosen: no "to check 0" read as none at all
    api.getLinkSuggestions.mockReturnValue(answer({ total: 2, counts: { high: 5, check: 0 }, locales: [locale()] }));
    await wrapper.find('#link-suggestions-level').setValue('high');
    await flushPromises();
    expect(summary()).toBe('Texts found: 2 · Suggestions: high 5');
  });

  it('keeps the filters in the address, and reads them from it', async () => {
    api.getLinkSuggestions.mockReturnValue(answer({ total: 1, counts: { high: 1 }, locales: [locale()] }));
    // as a page loaded again: an unknown value is no filter
    await router.replace({
      query: { level: 'check', type: 'r', lang: 'fr', rule: 'near_full', area: '50', action: 'x' },
    });
    const wrapper = mount(LinkSuggestions, { global: global() });
    await flushPromises();
    expect(api.getLinkSuggestions).toHaveBeenCalledWith(0, 30, {
      level: 'check',
      action: undefined,
      rule: 'near_full',
      docType: 'r',
      lang: 'fr',
      area: 50,
    });
    const value = (id: string) => (wrapper.find(`#link-suggestions-${id}`).element as HTMLSelectElement).value;
    expect(value('level')).toBe('check');
    // shown although it has no suggestion counted
    expect(value('rule')).toBe('near_full');

    await wrapper.find('#link-suggestions-level').setValue('');
    await wrapper.find('#link-suggestions-action').setValue('retarget');
    await flushPromises();
    // the range set aside with another filter changed
    expect(router.currentRoute.value.query).toEqual({ type: 'r', lang: 'fr', rule: 'near_full', action: 'retarget' });
  });

  it('follows the address changed otherwise: the tab clicked again shows every suggestion', async () => {
    api.getLinkSuggestions.mockReturnValue(answer({ total: 1, counts: { high: 1 }, locales: [locale()] }));
    await router.replace({ query: { level: 'check', type: 'r' } });
    const wrapper = mount(LinkSuggestions, { global: global() });
    await flushPromises();

    await router.push({ query: {} });
    await flushPromises();
    expect((wrapper.find('#link-suggestions-level').element as HTMLSelectElement).value).toBe('');
    expect((wrapper.find('#link-suggestions-type').element as HTMLSelectElement).value).toBe('');
    expect(api.getLinkSuggestions).toHaveBeenLastCalledWith(0, 30, expect.objectContaining({ level: undefined }));
    expect(api.getLinkSuggestions).toHaveBeenCalledTimes(2);
    expect(router.currentRoute.value.query).toEqual({});
  });

  it('asks before changes marked, not saved, are lost to other filters', async () => {
    api.getLinkSuggestions.mockReturnValue(answer({ total: 1, counts: { high: 1 }, locales: [locale()] }));
    const confirm = vi.fn(() => false);
    vi.stubGlobal('confirm', confirm);
    const wrapper = mount(LinkSuggestions, { global: global() });
    await flushPromises();
    const box = await opened(wrapper.findComponent(LinkSuggestionBox));
    await box.find('.suggestion-line .button.is-primary').trigger('click');

    await wrapper.find('#link-suggestions-level').setValue('check');
    await flushPromises();
    expect(confirm).toHaveBeenCalledTimes(1);
    // kept: the filters as they were, the mark too
    expect((wrapper.find('#link-suggestions-level').element as HTMLSelectElement).value).toBe('');
    expect(api.getLinkSuggestions).toHaveBeenCalledTimes(1);
    expect(wrapper.find('.is-draft').exists()).toBe(true);

    confirm.mockReturnValue(true);
    await wrapper.find('#link-suggestions-level').setValue('check');
    await flushPromises();
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(api.getLinkSuggestions).toHaveBeenCalledTimes(2);
    // nothing marked any more: no question
    await wrapper.find('#link-suggestions-level').setValue('high');
    await flushPromises();
    expect(confirm).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });

  it('waits for a save before the filters change: its box, and the Undo of what it saved, stay', async () => {
    api.getLinkSuggestions.mockReturnValue(answer({ total: 1, counts: { high: 1 }, locales: [locale()] }));
    let dismissed: (value: unknown) => void = () => {};
    api.dismissLinkSuggestion.mockReturnValue(new ApiData(new Promise((resolve) => (dismissed = resolve)) as never));
    const wrapper = mount(LinkSuggestions, { global: global() });
    await flushPromises();
    const box = await opened(wrapper.findComponent(LinkSuggestionBox));
    await box.find('button.dropdown-item').trigger('click');
    await save(box);
    await flushPromises();

    // the filters and the Quality dialog, in a fieldset disabled
    const level = () => wrapper.find('#link-suggestions-level').element as HTMLSelectElement;
    expect(level().matches(':disabled')).toBe(true);
    expect(wrapper.find('.quality-column button').element.matches(':disabled')).toBe(true);
    expect(wrapper.text()).toContain('The filters wait for the changes being saved.');

    dismissed({ data: { id: 11, outcome: 'dismissed', decision: 91 } });
    await flushPromises();
    expect(level().matches(':disabled')).toBe(false);
    expect(wrapper.text()).not.toContain('The filters wait');
    expect(wrapper.find('.is-done .undo').exists()).toBe(true);
    expect(api.getLinkSuggestions).toHaveBeenCalledTimes(1);
  });

  it('loads the list for filters set from the address once the saves are answered', async () => {
    api.getLinkSuggestions.mockReturnValue(answer({ total: 1, counts: { high: 1 }, locales: [locale()] }));
    vi.stubGlobal(
      'confirm',
      vi.fn(() => true)
    );
    let dismissed: (value: unknown) => void = () => {};
    api.dismissLinkSuggestion.mockReturnValue(new ApiData(new Promise((resolve) => (dismissed = resolve)) as never));
    await router.replace({ query: { level: 'check' } });
    const wrapper = mount(LinkSuggestions, { global: global() });
    await flushPromises();
    const box = await opened(wrapper.findComponent(LinkSuggestionBox));
    await box.find('button.dropdown-item').trigger('click');
    await save(box);
    await flushPromises();

    // the tab clicked again: every suggestion, once the dismissal is answered
    await router.push({ query: {} });
    await flushPromises();
    expect(api.getLinkSuggestions).toHaveBeenCalledTimes(1);
    expect(wrapper.findComponent(LinkSuggestionBox).exists()).toBe(true);

    dismissed({ data: { id: 11, outcome: 'dismissed', decision: 91 } });
    await flushPromises();
    expect(api.getLinkSuggestions).toHaveBeenCalledTimes(2);
    expect(api.getLinkSuggestions).toHaveBeenLastCalledWith(0, 30, expect.objectContaining({ level: undefined }));
    vi.unstubAllGlobals();
  });

  it('takes no change in the boxes, nor a page more, while the list waits to be loaded again', async () => {
    const second = locale({ document: { ...locale().document, document_id: 2 } });
    api.getLinkSuggestions.mockReturnValue(answer({ total: 50, counts: { high: 2 }, locales: [locale(), second] }));
    vi.stubGlobal(
      'confirm',
      vi.fn(() => true)
    );
    let dismissed: (value: unknown) => void = () => {};
    api.dismissLinkSuggestion.mockReturnValue(new ApiData(new Promise((resolve) => (dismissed = resolve)) as never));
    await router.replace({ query: { level: 'check' } });
    const wrapper = mount(LinkSuggestions, { global: global() });
    await flushPromises();
    const box = await opened(wrapper.findComponent(LinkSuggestionBox));
    await box.find('button.dropdown-item').trigger('click');
    await save(box);
    await flushPromises();
    const more = () => wrapper.findAll('button').find((b) => b.text() === 'More')!;
    expect(more().element.matches(':disabled')).toBe(false);
    expect(wrapper.findAllComponents(LinkSuggestionBox)[1].attributes('inert')).toBeUndefined();

    await router.push({ query: {} });
    await flushPromises();
    // a mark in another box would be lost with the list, unasked: the boxes are inert
    for (const other of wrapper.findAllComponents(LinkSuggestionBox)) {
      expect(other.attributes('inert')).toBeDefined();
    }
    expect(more().element.matches(':disabled')).toBe(true);
    expect(wrapper.text()).toContain('The list is loaded again once the changes being saved are answered.');

    dismissed({ data: { id: 11, outcome: 'dismissed', decision: 91 } });
    await flushPromises();
    expect(api.getLinkSuggestions).toHaveBeenCalledTimes(2);
    expect(wrapper.findAllComponents(LinkSuggestionBox)[0].attributes('inert')).toBeUndefined();
    expect(wrapper.text()).not.toContain('The list is loaded again');
    vi.unstubAllGlobals();
  });

  it('tries the first page again, with the filters chosen', async () => {
    api.getLinkSuggestions.mockReturnValue(failure(502));
    const wrapper = mount(LinkSuggestions, { global: global() });
    await flushPromises();
    expect(wrapper.text()).toContain('The suggestions could not be loaded.');

    api.getLinkSuggestions.mockReturnValue(answer({ total: 1, counts: { high: 1 }, locales: [locale()] }));
    await wrapper
      .findAll('.notification button')
      .find((b) => b.text() === 'Try again')!
      .trigger('click');
    await flushPromises();
    expect(api.getLinkSuggestions).toHaveBeenLastCalledWith(0, 30, expect.anything());
    expect(wrapper.text()).not.toContain('could not be loaded');
    expect(wrapper.findAllComponents(LinkSuggestionBox)).toHaveLength(1);
  });

  it('tries a page after the first again where it failed, the texts shown kept', async () => {
    const locales = (from: number, n: number) =>
      Array.from({ length: n }, (_, i) => locale({ document: { ...locale().document, document_id: from + i } }));
    api.getLinkSuggestions.mockReturnValue(answer({ total: 40, counts: {}, locales: locales(100, 30) }));
    const wrapper = mount(LinkSuggestions, { global: global() });
    await flushPromises();
    api.getLinkSuggestions.mockReturnValue(failure(502));
    await wrapper.find('.has-text-centered .button').trigger('click');
    await flushPromises();
    expect(wrapper.findAllComponents(LinkSuggestionBox)).toHaveLength(30);
    // told where the list stops, instead of More
    expect(wrapper.find('.has-text-centered .notification').text()).toContain('could not be loaded');
    expect(wrapper.findAll('.has-text-centered > .button')).toHaveLength(0);

    api.getLinkSuggestions.mockReturnValue(answer({ total: 40, counts: {}, locales: locales(130, 10) }));
    await wrapper.find('.has-text-centered .notification button').trigger('click');
    await flushPromises();
    expect(api.getLinkSuggestions).toHaveBeenLastCalledWith(30, 30, expect.anything());
    expect(wrapper.findAllComponents(LinkSuggestionBox)).toHaveLength(40);
    expect(wrapper.text()).not.toContain('could not be loaded');
  });

  it('asks the suggestions of every level and action first, and filters by range', async () => {
    api.getLinkSuggestions.mockReturnValue(
      answer({
        total: 1,
        ranges: [{ document_id: 50, title: 'Vanoise', texts: 1 }],
        counts: { high: 1 },
        locales: [locale()],
      })
    );
    const wrapper = mount(LinkSuggestions, { global: global() });
    await flushPromises();

    expect(api.getLinkSuggestions).toHaveBeenCalledWith(0, 30, {
      level: undefined,
      action: undefined,
      rule: undefined,
      docType: undefined,
      lang: undefined,
      area: undefined,
    });
    expect(wrapper.findAllComponents(LinkSuggestionBox)).toHaveLength(1);
    expect(wrapper.find('#link-suggestions-rule').text()).toContain('assoc_full (4)');

    await wrapper.find('#link-suggestions-area').setValue('50');
    await flushPromises();
    expect(api.getLinkSuggestions).toHaveBeenLastCalledWith(0, 30, expect.objectContaining({ area: 50 }));
    // the ranges stay those of the list without the area
    expect(wrapper.find('#link-suggestions-area').text()).toContain('Vanoise (1)');
  });

  it('starts the next page before the texts changed since they were loaded, and keeps More while texts are left', async () => {
    const locales = (from: number, n: number) =>
      Array.from({ length: n }, (_, i) => locale({ document: { ...locale().document, document_id: from + i } }));
    api.getLinkSuggestions.mockReturnValue(answer({ total: 61, counts: {}, locales: locales(100, 30) }));
    const wrapper = mount(LinkSuggestions, { global: global() });
    await flushPromises();

    // the high suggestion of the first text applied, a suggestion to check left: out of the list with level=high
    wrapper.findAllComponents(LinkSuggestionBox)[0]!.vm.$emit('changed');
    wrapper.findAllComponents(LinkSuggestionBox)[0]!.vm.$emit('changed');
    // 60 texts in the list now: the next page starts one text before (a text changed twice counts once)
    api.getLinkSuggestions.mockReturnValue(answer({ total: 60, counts: {}, locales: locales(130, 30) }));
    await wrapper.find('.has-text-centered .button').trigger('click');
    await flushPromises();
    expect(api.getLinkSuggestions).toHaveBeenLastCalledWith(29, 30, expect.anything());
    expect(wrapper.findAllComponents(LinkSuggestionBox)).toHaveLength(60);
    // 29 + 30 of the 60: one is left
    expect(wrapper.find('.has-text-centered .button').text()).toBe('More');

    api.getLinkSuggestions.mockReturnValue(answer({ total: 60, counts: {}, locales: locales(159, 2) }));
    await wrapper.find('.has-text-centered .button').trigger('click');
    await flushPromises();
    expect(api.getLinkSuggestions).toHaveBeenLastCalledWith(59, 30, expect.anything());
    // the one before is already there
    expect(wrapper.findAllComponents(LinkSuggestionBox)).toHaveLength(61);
    expect(wrapper.find('.has-text-centered .button').exists()).toBe(false);
  });

  it('starts the next page before its own when a text changed while it was asked', async () => {
    const locales = (from: number, n: number) =>
      Array.from({ length: n }, (_, i) => locale({ document: { ...locale().document, document_id: from + i } }));
    api.getLinkSuggestions.mockReturnValue(answer({ total: 60, counts: {}, locales: locales(100, 30) }));
    const wrapper = mount(LinkSuggestions, { global: global() });
    await flushPromises();

    let answerPage: (value: unknown) => void = () => undefined;
    api.getLinkSuggestions.mockReturnValue(new ApiData(new Promise((resolve) => (answerPage = resolve)) as never));
    await wrapper.find('.has-text-centered .button').trigger('click');
    expect(api.getLinkSuggestions).toHaveBeenLastCalledWith(30, 30, expect.anything());
    // the first text out of the list before the API computed the page: the 31st is now 30th
    wrapper.findAllComponents(LinkSuggestionBox)[0]!.vm.$emit('changed');
    answerPage({ data: { total: 59, counts: {}, locales: locales(131, 29) } });
    await flushPromises();
    expect(wrapper.findAllComponents(LinkSuggestionBox)).toHaveLength(59);
    expect(wrapper.find('.has-text-centered .button').text()).toBe('More');

    api.getLinkSuggestions.mockReturnValue(answer({ total: 59, counts: {}, locales: locales(130, 30) }));
    await wrapper.find('.has-text-centered .button').trigger('click');
    await flushPromises();
    expect(api.getLinkSuggestions).toHaveBeenLastCalledWith(29, 30, expect.anything());
    expect(wrapper.findAllComponents(LinkSuggestionBox)).toHaveLength(60);
    expect(wrapper.find('.has-text-centered .button').exists()).toBe(false);
  });

  it('starts the next page before its own when a change asked before is answered after it', async () => {
    const locales = (from: number, n: number) =>
      Array.from({ length: n }, (_, i) => locale({ document: { ...locale().document, document_id: from + i } }));
    api.getLinkSuggestions.mockReturnValue(answer({ total: 60, counts: {}, locales: locales(100, 30) }));
    const wrapper = mount(LinkSuggestions, { global: global() });
    await flushPromises();

    // an apply asked: the API does it before computing the page, the browser gets its answer after the page
    let done: (changed: boolean) => void = () => undefined;
    wrapper.findAllComponents(LinkSuggestionBox)[0]!.vm.$emit('asked', new Promise((resolve) => (done = resolve)));
    api.getLinkSuggestions.mockReturnValue(answer({ total: 59, counts: {}, locales: locales(131, 29) }));
    await wrapper.find('.has-text-centered .button').trigger('click');
    await flushPromises();
    expect(wrapper.find('.has-text-centered .button').text()).toBe('More');
    done(true);
    await flushPromises();

    api.getLinkSuggestions.mockReturnValue(answer({ total: 59, counts: {}, locales: locales(130, 30) }));
    await wrapper.find('.has-text-centered .button').trigger('click');
    await flushPromises();
    expect(api.getLinkSuggestions).toHaveBeenLastCalledWith(29, 30, expect.anything());
    expect(wrapper.findAllComponents(LinkSuggestionBox)).toHaveLength(60);
    expect(wrapper.find('.has-text-centered .button').exists()).toBe(false);
  });

  it('loads the list of other filters once a change asked before is answered', async () => {
    const locales = (from: number, n: number) =>
      Array.from({ length: n }, (_, i) => locale({ document: { ...locale().document, document_id: from + i } }));
    api.getLinkSuggestions.mockReturnValue(answer({ total: 60, counts: {}, locales: locales(100, 30) }));
    const wrapper = mount(LinkSuggestions, { global: global() });
    await flushPromises();

    // an apply asked, then the language chosen (from the address: the filters are disabled meanwhile)
    let done: (changed: boolean) => void = () => undefined;
    wrapper.findAllComponents(LinkSuggestionBox)[0]!.vm.$emit('asked', new Promise((resolve) => (done = resolve)));
    await router.push({ query: { lang: 'fr' } });
    await flushPromises();
    expect(api.getLinkSuggestions).toHaveBeenCalledTimes(1);
    done(true);
    await flushPromises();
    // asked after the change: the API counts it, the next page starts at the end of the first
    expect(api.getLinkSuggestions).toHaveBeenCalledTimes(2);
    expect(api.getLinkSuggestions).toHaveBeenLastCalledWith(0, 30, expect.objectContaining({ lang: 'fr' }));
    api.getLinkSuggestions.mockReturnValue(answer({ total: 59, counts: {}, locales: locales(130, 29) }));
    await wrapper.find('.has-text-centered .button').trigger('click');
    await flushPromises();
    expect(api.getLinkSuggestions).toHaveBeenLastCalledWith(30, 30, expect.objectContaining({ lang: 'fr' }));
  });

  it('asks one page at a time', async () => {
    const locales = (from: number, n: number) =>
      Array.from({ length: n }, (_, i) => locale({ document: { ...locale().document, document_id: from + i } }));
    api.getLinkSuggestions.mockReturnValue(answer({ total: 61, counts: {}, locales: locales(100, 30) }));
    const wrapper = mount(LinkSuggestions, { global: global() });
    await flushPromises();

    api.getLinkSuggestions.mockReturnValue(new ApiData(new Promise(() => undefined) as never));
    const more = wrapper.find('.has-text-centered .button');
    await more.trigger('click');
    expect(more.attributes('disabled')).toBeDefined();
    // the keyboard activates it as well: the click handler still refuses a second page
    await (wrapper.vm as unknown as { $: { setupState: { loadMore: () => void } } }).$.setupState.loadMore();
    expect(api.getLinkSuggestions).toHaveBeenCalledTimes(2);
  });

  it('goes past a page of texts already loaded, and counts the changed texts again when a page fails', async () => {
    const locales = (from: number, n: number) =>
      Array.from({ length: n }, (_, i) => locale({ document: { ...locale().document, document_id: from + i } }));
    api.getLinkSuggestions.mockReturnValue(answer({ total: 90, counts: {}, locales: locales(100, 30) }));
    const wrapper = mount(LinkSuggestions, { global: global() });
    await flushPromises();

    // every text loaded changed, all still first in the list
    wrapper.findAllComponents(LinkSuggestionBox).forEach((box) => box.vm.$emit('changed'));
    api.getLinkSuggestions.mockReturnValue(failure(500));
    await wrapper.find('.has-text-centered .button').trigger('click');
    await flushPromises();
    expect(api.getLinkSuggestions).toHaveBeenLastCalledWith(0, 30, expect.anything());

    // failed: asked again from the start
    api.getLinkSuggestions.mockReturnValue(answer({ total: 90, counts: {}, locales: locales(100, 30) }));
    await wrapper.find('.has-text-centered .button').trigger('click');
    await flushPromises();
    expect(api.getLinkSuggestions).toHaveBeenLastCalledWith(0, 30, expect.anything());
    expect(wrapper.findAllComponents(LinkSuggestionBox)).toHaveLength(30);

    // only texts already loaded: the next page starts after them
    api.getLinkSuggestions.mockReturnValue(answer({ total: 90, counts: {}, locales: locales(130, 30) }));
    await wrapper.find('.has-text-centered .button').trigger('click');
    await flushPromises();
    expect(api.getLinkSuggestions).toHaveBeenLastCalledWith(30, 30, expect.anything());
    expect(wrapper.findAllComponents(LinkSuggestionBox)).toHaveLength(60);
  });
});

describe('LinkSuggestionBox', () => {
  it('starts closed: the text and how many suggestions are left, opened by a click', async () => {
    const suggestions = [suggestion(11), suggestion(12, { level: 'check' }), suggestion(13)];
    const wrapper = mount(LinkSuggestionBox, { props: { locale: locale({ suggestions }) }, global: global() });
    const toggle = wrapper.find('.box-toggle');
    expect(wrapper.find('.box-header').text()).toContain('Galise');
    expect(toggle.text()).toContain('3 suggestions');
    expect(toggle.text()).toContain('2 high');
    expect(toggle.attributes('aria-expanded')).toBe('false');
    expect(wrapper.find('.suggestion-line').exists()).toBe(false);

    // a click on the header, out of the button, opens it too
    await wrapper.find('.box-title').trigger('click');
    expect(toggle.attributes('aria-expanded')).toBe('true');
    expect(wrapper.findAll('.suggestion-line')).toHaveLength(3);

    await toggle.trigger('click');
    expect(wrapper.find('.suggestion-line').exists()).toBe(false);
  });

  it('follows the link to the text without opening the box', async () => {
    const wrapper = mount(LinkSuggestionBox, { props: { locale: locale() }, global: global() });
    await wrapper.find('.box-title a').trigger('click');
    expect(wrapper.find('.box-toggle').attributes('aria-expanded')).toBe('false');
  });

  it('shows the words highlighted in their excerpt, the document to link and why', async () => {
    const wrapper = await opened(mount(LinkSuggestionBox, { props: { locale: locale() }, global: global() }));
    expect(wrapper.find('mark').text()).toBe('Galise');
    expect(wrapper.text()).toContain('Pointe de la Galise');
    expect(wrapper.text()).toContain('associated');
    expect(wrapper.text()).toContain('Vanoise');
  });

  it('shows the kind of a waypoint to link, with its icon', async () => {
    const hut = { ...carro, areas: [], waypoint_type: 'hut' };
    const wrapper = await opened(
      mount(LinkSuggestionBox, {
        props: { locale: locale({ suggestions: [suggestion(11, { target: hut })] }) },
        global: global(),
      })
    );
    const target = wrapper.find('.suggestion-line .link-suggestion-target');
    expect(target.find('icon-waypoint-type-stub').attributes('waypoint-type')).toBe('hut');
    expect(target.find('icon-document-stub').exists()).toBe(false);
    expect(target.find('.waypoint-type').text()).toBe('hut');
  });

  it('loads the whole paragraph for more context', async () => {
    const wrapper = await opened(mount(LinkSuggestionBox, { props: { locale: locale() }, global: global() }));
    await wrapper.find('.more-context').trigger('click');
    await flushPromises();
    expect(api.getDocumentLinkSuggestions).toHaveBeenCalledWith(1);
    expect(wrapper.find('.excerpt').text()).toContain('Une longue approche');
    expect(wrapper.find('.excerpt').text()).toContain('sans aucune difficulté.');
    expect(wrapper.find('.excerpt').text()).not.toContain('Intro');
    expect(wrapper.find('.more-context').text()).toBe('less');
  });

  it('does not use a text edited since the list was loaded', async () => {
    api.getDocumentLinkSuggestions.mockReturnValue(
      answer({
        document: galise,
        locales: [{ lang: 'fr', version: 4, fields: { description: 'Intro. ' + TEXT }, suggestions: [] }],
      })
    );
    const wrapper = await opened(mount(LinkSuggestionBox, { props: { locale: locale() }, global: global() }));
    await wrapper.find('.more-context').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('The text changed since the list was loaded.');
    // the excerpt of the list, not the words at its positions in the new text
    expect(wrapper.find('mark').text()).toBe('Galise');
    expect(wrapper.find('.more-context').text()).toBe('more context');

    await wrapper
      .findAll('.suggestion-line .buttons .button')
      .find((b) => b.text() === 'Correct')!
      .trigger('click');
    await flushPromises();
    expect(wrapper.findComponent(LinkSuggestionCorrect).exists()).toBe(false);
  });

  it('tells the text could not be loaded, and tries again', async () => {
    api.getDocumentLinkSuggestions.mockReturnValue(failure(500));
    const wrapper = await opened(mount(LinkSuggestionBox, { props: { locale: locale() }, global: global() }));
    const correct = () =>
      wrapper
        .findAll('.suggestion-line .buttons .button')
        .find((b) => b.text() === 'Correct')!
        .trigger('click');
    await correct();
    await flushPromises();
    expect(wrapper.text()).toContain('The text could not be loaded.');
    expect(wrapper.findComponent(LinkSuggestionCorrect).exists()).toBe(false);

    api.getDocumentLinkSuggestions.mockReturnValue(
      answer({
        document: galise,
        locales: [{ lang: 'fr', version: 3, fields: { description: TEXT }, suggestions: [] }],
      })
    );
    await correct();
    await flushPromises();
    expect(wrapper.text()).not.toContain('The text could not be loaded.');
    expect(wrapper.findComponent(LinkSuggestionCorrect).exists()).toBe(true);
  });

  it('applies a suggestion: the text written, the suggestions left and the change to see', async () => {
    api.applyLinkSuggestions.mockReturnValue(
      answer({
        document_id: 1,
        lang: 'fr',
        version: 4,
        versions: { from: 10, to: 12 },
        comment: 'Liens internes ajoutés : 1',
        applied: 1,
        corrected: 0,
        decisions: [{ suggestion: 11, decision: 90 }],
        suggestions: [],
      })
    );
    const wrapper = await opened(mount(LinkSuggestionBox, { props: { locale: locale() }, global: global() }));
    await applyFirst(wrapper);
    await flushPromises();

    expect(api.applyLinkSuggestions).toHaveBeenCalledWith(1, 'fr', 3, [{ id: 11 }]);
    expect(wrapper.find('mark').exists()).toBe(false);
    const done = wrapper.find('.is-done');
    expect(done.text()).toContain('Done');
    expect(done.find('a[href="/routes/diff/1/fr/10/12"]').exists()).toBe(true);
    expect(wrapper.emitted('changed')).toHaveLength(1);
  });

  it('tells where the document is linked already', async () => {
    const link = (start: number): [string, number, number] => ['description', start, start + 20];
    const suggestions = [
      suggestion(11, { links: [link(0)] }),
      suggestion(12, { start: AGAIN, end: AGAIN + 6, links: [link(AGAIN + 10)] }),
      suggestion(13, { start: AGAIN + 8, end: AGAIN + 14, main: false }),
      suggestion(14, { start: AGAIN + 20, end: AGAIN + 26 }),
    ];
    const wrapper = await opened(
      mount(LinkSuggestionBox, { props: { locale: locale({ suggestions }) }, global: global() })
    );
    expect(
      wrapper
        .findAll('.suggestion-line')
        .map((line) => line.find('.already-linked').exists() && line.find('.already-linked').text())
    ).toEqual(['already linked before', 'already linked further on', 'other mention', false]);
  });

  it('chooses one link per document, or all of them', async () => {
    const carro = { ...galise, document_id: 8, title: 'Carro' };
    const suggestions = [
      suggestion(11, { main: false }),
      suggestion(12, { start: AGAIN, end: AGAIN + 6 }),
      // linked further on in the text: not by the first button
      suggestion(13, {
        start: AGAIN + 8,
        end: AGAIN + 14,
        target: carro,
        links: [['description', AGAIN + 30, AGAIN + 40]],
      }),
    ];
    const buttons = async () => {
      const wrapper = await opened(
        mount(LinkSuggestionBox, { props: { locale: locale({ suggestions }) }, global: global() })
      );
      const find = (text: string) => wrapper.findAll('.buttons .button').find((b) => b.text() === text);
      return { wrapper, find };
    };
    api.applyLinkSuggestions.mockReturnValue(pending());

    const one = await buttons();
    await one.find('Choose one high link per document (1)')!.trigger('click');
    // that document has its link: only the others are left to choose
    expect(one.wrapper.text()).not.toContain('per document');
    expect(one.find('Choose all the high links (2)')).toBeDefined();
    await save(one.wrapper);
    expect(api.applyLinkSuggestions).toHaveBeenLastCalledWith(1, 'fr', 3, [{ id: 12 }]);

    const all = await buttons();
    await all.find('Choose all the high links (3)')!.trigger('click');
    await save(all.wrapper);
    expect(api.applyLinkSuggestions).toHaveBeenLastCalledWith(1, 'fr', 3, [{ id: 11 }, { id: 12 }, { id: 13 }]);
  });

  it('dismisses all the mentions of a document at once, but those marked to link', async () => {
    api.dismissLinkSuggestion.mockReturnValue(answer({ id: 12, outcome: 'dismissed', decision: 91 }));
    const suggestions = [
      suggestion(11),
      suggestion(12, { start: AGAIN, end: AGAIN + 6 }),
      suggestion(13, { start: AGAIN + 8, end: AGAIN + 14 }),
    ];
    const mentions = suggestions.slice(1);
    api.applyLinkSuggestions.mockReturnValue(
      answer({ version: 4, versions: { from: 3, to: 4 }, decisions: [], suggestions: mentions })
    );
    const wrapper = await opened(
      mount(LinkSuggestionBox, { props: { locale: locale({ suggestions }) }, global: global() })
    );
    const lines = () => wrapper.findAll('.suggestion-line');
    await lines()[0]!.find('.button.is-primary').trigger('click');
    await lines()[1]!.find('button.dropdown-item').trigger('click');
    expect(wrapper.findAll('.draft-state')).toHaveLength(3);
    expect(wrapper.find('.save-summary').text()).toBe('1 link: one version of the text · 1 dismissal');

    // cancelled together, the link kept
    await lines()[2]!.find('.draft-state button').trigger('click');
    expect(wrapper.findAll('.draft-state')).toHaveLength(1);

    await lines()[2]!.find('button.dropdown-item').trigger('click');
    await save(wrapper);
    await flushPromises();
    expect(api.dismissLinkSuggestion).toHaveBeenCalledTimes(1);
    expect(wrapper.findAll('.suggestion-line:not(.is-done)')).toHaveLength(0);
  });

  it('lists the suggestions in the order of the document', async () => {
    const suggestions = [
      suggestion(11, { field: 'description', start: 40, end: 46 }),
      suggestion(12, { field: 'description', start: 5, end: 11 }),
      suggestion(13, { field: 'summary', start: 20, end: 26 }),
    ];
    const wrapper = await opened(
      mount(LinkSuggestionBox, { props: { locale: locale({ suggestions }) }, global: global() })
    );
    expect(wrapper.findAll('.suggestion-line > .excerpt .field-name').map((f) => f.text())).toEqual([
      'summary',
      'description',
      'description',
    ]);
  });

  it('chooses everything reliable at once, saved with the rest', async () => {
    api.applyLinkSuggestions.mockReturnValue(pending());
    const suggestions = [suggestion(11), suggestion(12, { level: 'check' }), suggestion(13, { stale: true })];
    const wrapper = await opened(
      mount(LinkSuggestionBox, { props: { locale: locale({ suggestions }) }, global: global() })
    );
    const all = wrapper.findAll('.buttons .button').find((b) => b.text() === 'Choose all the high links (1)')!;
    await all.trigger('click');
    expect(api.applyLinkSuggestions).not.toHaveBeenCalled();
    expect(wrapper.text()).not.toContain('Choose all the high links (1)');
    await save(wrapper);
    expect(api.applyLinkSuggestions).toHaveBeenCalledWith(1, 'fr', 3, [{ id: 11 }]);
  });

  it('hides the button of the high suggestions once none is left', async () => {
    const left = suggestion(12, { level: 'check' });
    api.applyLinkSuggestions.mockReturnValue(
      answer({ version: 4, versions: { from: 3, to: 4 }, decisions: [], suggestions: [left] })
    );
    const suggestions = [suggestion(11), left];
    const wrapper = await opened(
      mount(LinkSuggestionBox, { props: { locale: locale({ suggestions }) }, global: global() })
    );
    await wrapper
      .findAll('.buttons .button')
      .find((b) => b.text() === 'Choose all the high links (1)')!
      .trigger('click');
    await save(wrapper);
    await flushPromises();
    expect(wrapper.text()).not.toContain('high link');
    // the one to check, still to apply one by one
    expect(wrapper.findAll('.suggestion-line .button.is-primary')).toHaveLength(1);
    expect(wrapper.text()).toContain('Open the editor');
  });

  it('tells a text changed since, and loads it again', async () => {
    api.applyLinkSuggestions.mockReturnValue(failure(409));
    const wrapper = await opened(mount(LinkSuggestionBox, { props: { locale: locale() }, global: global() }));
    await applyFirst(wrapper);
    await flushPromises();
    expect(wrapper.text()).toContain('The text changed since the list was loaded.');

    api.getDocumentLinkSuggestions.mockReturnValue(
      answer({
        document: galise,
        locales: [{ lang: 'fr', version: 5, fields: { description: TEXT }, suggestions: [suggestion(14)] }],
      })
    );
    await wrapper.find('.notification button').trigger('click');
    await flushPromises();
    expect(wrapper.text()).not.toContain('The text changed since');
    // the whole paragraph: this route gives no excerpt
    expect(wrapper.find('.excerpt').text()).toContain('Une longue approche');

    api.applyLinkSuggestions.mockReturnValue(pending());
    // the mark of a suggestion gone: dropped
    expect(wrapper.find('.save-bar').exists()).toBe(false);
    await applyFirst(wrapper);
    expect(api.applyLinkSuggestions).toHaveBeenLastCalledWith(1, 'fr', 5, [{ id: 14 }]);
    expect(wrapper.emitted('changed')).toHaveLength(1);
  });

  it('tells an apply left unanswered may have been saved, and asks to load the text again', async () => {
    api.applyLinkSuggestions.mockReturnValue(new ApiData(Promise.reject(new Error('Network Error'))));
    const wrapper = await opened(mount(LinkSuggestionBox, { props: { locale: locale() }, global: global() }));
    await applyFirst(wrapper);
    await flushPromises();

    await expect(wrapper.emitted('asked')![0]![0]).resolves.toBe(true);
    expect(wrapper.text()).toContain('No answer from the server: the change may have been made.');
    expect(wrapper.text()).not.toContain('The change failed.');
    // no other decision on suggestions that may be gone: no save, no undo, no mark
    expect(wrapper.find('.save-bar .button.is-primary').attributes('disabled')).toBeDefined();

    api.getDocumentLinkSuggestions.mockReturnValue(
      answer({
        document: galise,
        locales: [{ lang: 'fr', version: 5, fields: { description: TEXT }, suggestions: [suggestion(14)] }],
      })
    );
    await wrapper.find('.notification button').trigger('click');
    await flushPromises();
    expect(wrapper.text()).not.toContain('No answer from the server');
    expect(wrapper.find('.suggestion-line .button.is-primary').attributes('disabled')).toBeUndefined();
  });

  it('tells an apply refused by the API failed, nothing saved', async () => {
    api.applyLinkSuggestions.mockReturnValue(failure(500));
    const wrapper = await opened(mount(LinkSuggestionBox, { props: { locale: locale() }, global: global() }));
    await applyFirst(wrapper);
    await flushPromises();

    await expect(wrapper.emitted('asked')![0]![0]).resolves.toBe(false);
    expect(wrapper.text()).toContain('The change failed.');
    // tried again at will: the marks kept
    expect(wrapper.find('.save-bar .button.is-primary').attributes('disabled')).toBeUndefined();

    // or the text loaded again, in its place in the list
    await wrapper.find('.notification button').trigger('click');
    await flushPromises();
    expect(api.getDocumentLinkSuggestions).toHaveBeenCalledTimes(1);
    expect(wrapper.text()).not.toContain('The change failed.');
  });

  it('loads the text again once, while it is asked', async () => {
    api.applyLinkSuggestions.mockReturnValue(failure(409));
    const wrapper = await opened(mount(LinkSuggestionBox, { props: { locale: locale() }, global: global() }));
    await applyFirst(wrapper);
    await flushPromises();
    api.getDocumentLinkSuggestions.mockClear();
    api.getDocumentLinkSuggestions.mockReturnValue(pending());
    const button = wrapper.find('.notification button');
    await button.trigger('click');
    expect(button.attributes('disabled')).toBeDefined();
    await button.trigger('click');
    expect(api.getDocumentLinkSuggestions).toHaveBeenCalledTimes(1);
  });

  it('tells the list a text emptied by another moderator meanwhile', async () => {
    api.applyLinkSuggestions.mockReturnValue(failure(409));
    const wrapper = await opened(mount(LinkSuggestionBox, { props: { locale: locale() }, global: global() }));
    await applyFirst(wrapper);
    await flushPromises();
    api.getDocumentLinkSuggestions.mockReturnValue(
      answer({
        document: galise,
        locales: [{ lang: 'fr', version: 5, fields: { description: TEXT }, suggestions: [] }],
      })
    );
    await wrapper.find('.notification button').trigger('click');
    await flushPromises();
    expect(wrapper.emitted('changed')).toHaveLength(1);
  });

  it('does not show the text of the version before an apply', async () => {
    const shifted = 'Ajout. ' + TEXT;
    const second = suggestion(12, {
      start: AGAIN,
      end: AGAIN + 6,
      excerpt: apiExcerpt(AGAIN, AGAIN + 6),
    });
    api.applyLinkSuggestions.mockReturnValue(
      answer({
        document_id: 1,
        lang: 'fr',
        version: 4,
        versions: { from: 10, to: 12 },
        comment: '',
        applied: 1,
        corrected: 0,
        decisions: [{ suggestion: 11, decision: 90 }],
        suggestions: [{ ...second, start: AGAIN + 7, end: AGAIN + 13 }],
      })
    );
    const wrapper = await opened(
      mount(LinkSuggestionBox, {
        props: { locale: locale({ suggestions: [suggestion(11), second] }) },
        global: global(),
      })
    );
    // the texts of version 3 loaded
    await wrapper.find('.more-context').trigger('click');
    await flushPromises();
    await applyFirst(wrapper);
    await flushPromises();

    // version 4 asked: the excerpt until it is there, not the words of version 3 at the new positions
    let answerTexts: (value: unknown) => void = () => undefined;
    api.getDocumentLinkSuggestions.mockReturnValue(
      new ApiData(new Promise((resolve) => (answerTexts = resolve)) as never)
    );
    await wrapper.find('.more-context').trigger('click');
    expect(wrapper.find('mark').text()).toBe('Galise');
    expect(wrapper.find('.excerpt').text()).not.toContain('Une longue approche');
    answerTexts({
      data: {
        document: galise,
        locales: [{ lang: 'fr', version: 4, fields: { description: shifted }, suggestions: [] }],
      },
    });
    await flushPromises();
    expect(wrapper.find('mark').text()).toBe('Galise');
    expect(wrapper.find('.excerpt').text()).toContain('Une longue approche');
  });

  it('corrects the suggestion as an apply left it, while its text was loaded', async () => {
    const second = suggestion(12, { start: AGAIN, end: AGAIN + 6 });
    let answerTexts: (value: unknown) => void = () => undefined;
    api.getDocumentLinkSuggestions.mockReturnValue(
      new ApiData(new Promise((resolve) => (answerTexts = resolve)) as never)
    );
    api.applyLinkSuggestions.mockReturnValue(
      answer({
        document_id: 1,
        lang: 'fr',
        version: 4,
        versions: { from: 10, to: 12 },
        comment: '',
        applied: 1,
        corrected: 0,
        decisions: [{ suggestion: 11, decision: 90 }],
        suggestions: [{ ...second, start: AGAIN + 7, end: AGAIN + 13 }],
      })
    );
    const wrapper = await opened(
      mount(LinkSuggestionBox, {
        props: { locale: locale({ suggestions: [suggestion(11), second] }) },
        global: global(),
      })
    );
    const lines = wrapper.findAll('.suggestion-line');
    await lines[1]!
      .findAll('.button')
      .find((b) => b.text() === 'Correct')!
      .trigger('click');
    await lines[0]!.find('.button.is-primary').trigger('click');
    await save(wrapper);
    await flushPromises();

    // the answer of the load asked before the apply: version 3, dropped; the text loaded again
    api.getDocumentLinkSuggestions.mockReturnValue(
      answer({
        document: galise,
        locales: [{ lang: 'fr', version: 4, fields: { description: 'Ajout. ' + TEXT }, suggestions: [] }],
      })
    );
    answerTexts({
      data: { document: galise, locales: [{ lang: 'fr', version: 3, fields: { description: TEXT }, suggestions: [] }] },
    });
    await flushPromises();
    expect(wrapper.text()).not.toContain('The text changed since');
    const dialog = wrapper.findComponent(LinkSuggestionCorrect);
    expect(dialog.props('suggestion').start).toBe(AGAIN + 7);
    expect(dialog.find('.word.is-selected').text()).toBe('Galise');
  });

  it('does not open Correct while an apply is pending', async () => {
    const second = suggestion(12, { start: AGAIN, end: AGAIN + 6 });
    let answerTexts: (value: unknown) => void = () => undefined;
    api.getDocumentLinkSuggestions.mockReturnValue(
      new ApiData(new Promise((resolve) => (answerTexts = resolve)) as never)
    );
    api.applyLinkSuggestions.mockReturnValue(pending());
    const wrapper = await opened(
      mount(LinkSuggestionBox, {
        props: { locale: locale({ suggestions: [suggestion(11), second] }) },
        global: global(),
      })
    );
    const lines = wrapper.findAll('.suggestion-line');
    await lines[1]!
      .findAll('.button')
      .find((b) => b.text() === 'Correct')!
      .trigger('click');
    await lines[0]!.find('.button.is-primary').trigger('click');
    await save(wrapper);
    // the text of this version, before the apply answers
    answerTexts({
      data: { document: galise, locales: [{ lang: 'fr', version: 3, fields: { description: TEXT }, suggestions: [] }] },
    });
    await flushPromises();
    expect(wrapper.findComponent(LinkSuggestionCorrect).exists()).toBe(false);
  });

  it('closes an open Correct once an apply changed its text', async () => {
    api.getDocumentLinkSuggestions.mockReturnValue(
      answer({
        document: galise,
        locales: [{ lang: 'fr', version: 3, fields: { description: TEXT }, suggestions: [] }],
      })
    );
    api.applyLinkSuggestions.mockReturnValue(
      answer({
        document_id: 1,
        lang: 'fr',
        version: 4,
        versions: { from: 10, to: 12 },
        comment: 'Liens internes ajoutés : 1',
        applied: 1,
        corrected: 0,
        decisions: [{ suggestion: 11, decision: 90 }],
        suggestions: [suggestion(12, { start: AGAIN, end: AGAIN + 6 })],
      })
    );
    const second = suggestion(12, { start: AGAIN, end: AGAIN + 6 });
    const wrapper = await opened(
      mount(LinkSuggestionBox, {
        props: { locale: locale({ suggestions: [suggestion(11), second] }) },
        global: global(),
      })
    );
    const lines = wrapper.findAll('.suggestion-line');
    await lines[1]!
      .findAll('.button')
      .find((b) => b.text() === 'Correct')!
      .trigger('click');
    await flushPromises();
    expect(wrapper.findComponent(LinkSuggestionCorrect).exists()).toBe(true);
    // the modal does not keep the focus: Apply of another suggestion, and Save, reached behind it
    await lines[0]!.find('.button.is-primary').trigger('click');
    await save(wrapper);
    await flushPromises();
    expect(wrapper.findComponent(LinkSuggestionCorrect).exists()).toBe(false);
    const asked = wrapper.emitted('asked')!;
    expect(asked).toHaveLength(1);
    await expect(asked[0]![0]).resolves.toBe(true);
  });

  it('forgets a failed reload once the text is loaded', async () => {
    api.applyLinkSuggestions.mockReturnValue(failure(409));
    const wrapper = await opened(mount(LinkSuggestionBox, { props: { locale: locale() }, global: global() }));
    await applyFirst(wrapper);
    await flushPromises();
    api.getDocumentLinkSuggestions.mockReturnValue(failure(500));
    await wrapper.find('.notification button').trigger('click');
    await flushPromises();
    api.getDocumentLinkSuggestions.mockReturnValue(
      answer({
        document: galise,
        locales: [{ lang: 'fr', version: 5, fields: { description: TEXT }, suggestions: [suggestion(14)] }],
      })
    );
    await wrapper.find('.notification button').trigger('click');
    await flushPromises();
    expect(wrapper.text()).not.toContain('The text changed since');
    expect(wrapper.text()).not.toContain('The change failed.');
  });

  it('dismisses with a reason', async () => {
    api.dismissLinkSuggestion.mockReturnValue(answer({ id: 11, outcome: 'dismissed', decision: 91 }));
    const wrapper = await opened(mount(LinkSuggestionBox, { props: { locale: locale() }, global: global() }));
    // opened by a click too, for the keyboard
    const dropdown = wrapper.find('.dropdown');
    await dropdown.find('.dropdown-trigger button').trigger('click');
    expect(dropdown.classes()).toContain('is-active');
    expect(dropdown.find('.dropdown-trigger button').attributes('aria-expanded')).toBe('true');
    await dropdown.find('button.dropdown-item').trigger('click');
    expect(wrapper.find('.draft-state').text()).toContain('Dismissed when saved: Wrong document');
    await save(wrapper);
    await flushPromises();
    expect(api.dismissLinkSuggestion).toHaveBeenCalledWith(11, 'wrong_target');
    expect(wrapper.find('.is-done').text()).toContain('Dismissed');
    expect(wrapper.find('.dropdown').exists()).toBe(false);
  });

  it('tells a dismissal left unanswered may have been saved', async () => {
    api.dismissLinkSuggestion.mockReturnValue(failure(504));
    const wrapper = await opened(mount(LinkSuggestionBox, { props: { locale: locale() }, global: global() }));
    const dropdown = wrapper.find('.dropdown');
    await dropdown.find('.dropdown-trigger button').trigger('click');
    await dropdown.find('button.dropdown-item').trigger('click');
    await save(wrapper);
    await flushPromises();

    await expect(wrapper.emitted('asked')![0]![0]).resolves.toBe(true);
    expect(wrapper.text()).toContain('No answer from the server: the change may have been made.');
    expect(wrapper.find('.save-bar .button.is-primary').attributes('disabled')).toBeDefined();
  });

  it('closes an open correction when a decision behind it is left unanswered', async () => {
    let unanswered: (error: unknown) => void = () => {};
    api.applyLinkSuggestions.mockReturnValue(new ApiData(new Promise((_, reject) => (unanswered = reject)) as never));
    const suggestions = [suggestion(11), suggestion(12, { level: 'check' })];
    const wrapper = await opened(
      mount(LinkSuggestionBox, { props: { locale: locale({ suggestions }) }, global: global() })
    );
    // the correction of a suggestion open, then an apply behind it (the dialog does not hold the keyboard)
    await wrapper
      .findAll('.suggestion-line .buttons .button')
      .filter((b) => b.text() === 'Correct')[1]!
      .trigger('click');
    await flushPromises();
    const dialog = wrapper.findComponent(LinkSuggestionCorrect);
    expect(dialog.exists()).toBe(true);
    await wrapper.findAll('.suggestion-line .button.is-primary')[0]!.trigger('click');
    await save(wrapper);

    unanswered(new Error('Network Error'));
    await flushPromises();
    expect(wrapper.findComponent(LinkSuggestionCorrect).exists()).toBe(false);
    // its Apply, had it been clicked, would not reach the API
    dialog.vm.$emit('apply', { id: 12 }, galise);
    await flushPromises();
    expect(api.applyLinkSuggestions).toHaveBeenCalledTimes(1);
  });

  it('names the toggle by its text and what is left, also with no suggestion left', async () => {
    const wrapper = mount(LinkSuggestionBox, {
      props: { locale: locale({ suggestions: [] }) },
      global: global(),
      attachTo: document.body,
    });
    const toggle = wrapper.find('.box-toggle');
    // the accessible name: the elements it is labelled by, in order
    const name = toggle
      .attributes('aria-labelledby')!
      .split(' ')
      .map((id) => document.getElementById(id)!.textContent!.replace(/\s+/g, ' ').trim())
      .join(' ');
    expect(name).toContain('Galise');
    expect(name).toContain('fr');
    expect(name).toMatch(/All handled$/);
    wrapper.unmount();
  });

  it('gives the texts asked during a reload from that reload', async () => {
    api.applyLinkSuggestions.mockReturnValue(failure(409));
    const wrapper = await opened(mount(LinkSuggestionBox, { props: { locale: locale() }, global: global() }));
    await applyFirst(wrapper);
    await flushPromises();
    api.getDocumentLinkSuggestions.mockClear();

    let reloaded: (value: unknown) => void = () => {};
    api.getDocumentLinkSuggestions.mockReturnValue(
      new ApiData(new Promise((resolve) => (reloaded = resolve)) as never)
    );
    await wrapper.find('.notification button').trigger('click');
    // more context while it is loaded again: no load of its own, which could answer after
    await wrapper.find('.more-context').trigger('click');
    expect(api.getDocumentLinkSuggestions).toHaveBeenCalledTimes(1);

    reloaded({
      data: {
        document: galise,
        locales: [{ lang: 'fr', version: 5, fields: { description: TEXT }, suggestions: [suggestion(14)] }],
      },
    });
    await flushPromises();
    expect(wrapper.text()).not.toContain('The text changed since');
    expect(wrapper.find('.excerpt').text()).toContain('Une longue approche');
  });

  it('closes the correction of a suggestion dismissed behind it', async () => {
    api.dismissLinkSuggestion.mockReturnValue(answer({ id: 11, outcome: 'dismissed', decision: 91 }));
    const suggestions = [suggestion(11), suggestion(12, { level: 'check' })];
    const wrapper = await opened(
      mount(LinkSuggestionBox, { props: { locale: locale({ suggestions }) }, global: global() })
    );
    await wrapper
      .findAll('.suggestion-line .buttons .button')
      .filter((b) => b.text() === 'Correct')[0]!
      .trigger('click');
    await flushPromises();
    const dialog = wrapper.findComponent(LinkSuggestionCorrect);
    expect(dialog.exists()).toBe(true);

    await wrapper.findAll('.dropdown')[0]!.find('button.dropdown-item').trigger('click');
    await save(wrapper);
    await flushPromises();
    expect(wrapper.findComponent(LinkSuggestionCorrect).exists()).toBe(false);
    // its Apply, had it been clicked, would not reach the API
    dialog.vm.$emit('apply', { id: 11 }, galise);
    await flushPromises();
    expect(api.applyLinkSuggestions).not.toHaveBeenCalled();
  });

  it('keeps a correction while a decision behind it is pending', async () => {
    let dismissed: (value: unknown) => void = () => {};
    api.dismissLinkSuggestion.mockReturnValue(new ApiData(new Promise((resolve) => (dismissed = resolve)) as never));
    api.applyLinkSuggestions.mockReturnValue(pending());
    // of another document: the mentions of the same one are dismissed together
    const carro = { ...galise, document_id: 8, title: 'Carro' };
    const suggestions = [suggestion(11), suggestion(12, { level: 'check', target: carro })];
    const wrapper = await opened(
      mount(LinkSuggestionBox, { props: { locale: locale({ suggestions }) }, global: global() })
    );
    await wrapper
      .findAll('.suggestion-line .buttons .button')
      .filter((b) => b.text() === 'Correct')[1]!
      .trigger('click');
    await flushPromises();
    // another suggestion dismissed behind the dialog, saved
    await wrapper.findAll('.dropdown')[0]!.find('button.dropdown-item').trigger('click');
    await save(wrapper);
    const dialog = wrapper.findComponent(LinkSuggestionCorrect);
    expect(dialog.find('.button.is-primary').attributes('disabled')).toBeDefined();
    dialog.vm.$emit('apply', { id: 12 }, carro);
    await flushPromises();
    expect(wrapper.findComponent(LinkSuggestionCorrect).exists()).toBe(true);
    expect(api.applyLinkSuggestions).not.toHaveBeenCalled();

    dismissed({ data: { id: 11, outcome: 'dismissed', decision: 91 } });
    await flushPromises();
    await wrapper.findComponent(LinkSuggestionCorrect).find('.button.is-primary').trigger('click');
    await save(wrapper);
    expect(api.applyLinkSuggestions).toHaveBeenCalledWith(1, 'fr', 3, [{ id: 12 }]);
  });

  it('corrects: other words and another document', async () => {
    api.applyLinkSuggestions.mockReturnValue(pending());
    const wrapper = await opened(mount(LinkSuggestionBox, { props: { locale: locale() }, global: global() }));
    await wrapper
      .findAll('.suggestion-line .buttons .button')
      .find((b) => b.text() === 'Correct')!
      .trigger('click');
    await flushPromises();
    const dialog = wrapper.findComponent(LinkSuggestionCorrect);
    expect(dialog.exists()).toBe(true);
    // Cancel only: no other way to close it
    expect(dialog.findAll('button:not(.word)').map((b) => b.text())).toEqual(['Cancel', 'Apply the correction']);

    // "la" before the words: the link takes it
    const words = dialog.findAll('.word');
    const la = words[words.findIndex((w) => w.classes('is-selected')) - 1]!;
    expect(la.text()).toBe('la');
    await la.trigger('click');
    expect(dialog.text()).toContain('[[waypoints/7|la Galise]]');
    expect(la.attributes('aria-pressed')).toBe('true');

    dialog.findComponent({ name: 'InputDocument' }).vm.$emit('add', { document_id: 8, type: 'w', title: carro.title });
    await flushPromises();
    expect(dialog.text()).toContain('[[waypoints/8|la Galise]]');

    await dialog.findAll('button').at(-1)!.trigger('click');
    expect(wrapper.findComponent(LinkSuggestionCorrect).exists()).toBe(false);
    expect(wrapper.find('.draft-state').text()).toContain('Linked to Refuge du Carro when saved');
    await save(wrapper);
    expect(api.applyLinkSuggestions).toHaveBeenCalledWith(1, 'fr', 3, [
      { id: 11, field: 'description', start: AT - 3, end: AT + 6, target_id: 8 },
    ]);
  });

  it('shows the words corrected in the list, once marked then once saved', async () => {
    api.applyLinkSuggestions.mockReturnValue(
      answer({
        document_id: 1,
        lang: 'fr',
        version: 4,
        versions: { from: 10, to: 12 },
        comment: '',
        applied: 0,
        corrected: 1,
        decisions: [{ suggestion: 11, decision: 90 }],
        suggestions: [],
      })
    );
    const wrapper = await opened(mount(LinkSuggestionBox, { props: { locale: locale() }, global: global() }));
    const correctFirstWord = async () => {
      await wrapper
        .findAll('.suggestion-line .buttons .button')
        .find((b) => b.text() === 'Correct')!
        .trigger('click');
      await flushPromises();
      const dialog = wrapper.findComponent(LinkSuggestionCorrect);
      const words = dialog.findAll('.word');
      await words[words.findIndex((w) => w.classes('is-selected')) - 1]!.trigger('click');
      await dialog.findAll('button').at(-1)!.trigger('click');
    };
    await correctFirstWord();
    expect(wrapper.find('mark').text()).toBe('la Galise');
    expect(wrapper.find('.excerpt').text()).toContain('Monter à la Galise par le col');
    await wrapper.find('.more-context').trigger('click');
    await flushPromises();
    expect(wrapper.find('mark').text()).toBe('la Galise');
    expect(wrapper.find('.excerpt').text()).toContain('sans aucune difficulté.');

    // the suggested words again once cancelled
    await wrapper.find('.draft-state button').trigger('click');
    expect(wrapper.find('mark').text()).toBe('Galise');

    await correctFirstWord();
    await save(wrapper);
    await flushPromises();
    expect(wrapper.find('.is-done .has-text-weight-semibold').text()).toBe('la Galise');
  });

  describe('marks, saved together, and undo', () => {
    const second = () => suggestion(12, { start: AGAIN, end: AGAIN + 6, level: 'check' });
    const applied = (extra: object = {}) =>
      answer({
        document_id: 1,
        lang: 'fr',
        version: 4,
        versions: { from: 10, to: 12 },
        comment: 'Liens internes ajoutés : 1',
        applied: 1,
        corrected: 0,
        decisions: [{ suggestion: 11, decision: 90 }],
        suggestions: [],
        ...extra,
      });
    const twoLines = () =>
      opened(
        mount(LinkSuggestionBox, {
          props: { locale: locale({ suggestions: [suggestion(11), second()] }) },
          global: global(),
        })
      );

    it('marks without writing, until the changes are saved: one version, then the dismissals', async () => {
      const order: string[] = [];
      api.applyLinkSuggestions.mockImplementation(() => {
        order.push('apply');
        return applied({ suggestions: [{ ...second(), start: AGAIN + 7, end: AGAIN + 13 }] });
      });
      api.dismissLinkSuggestion.mockImplementation(() => {
        order.push('dismiss');
        return answer({ id: 12, outcome: 'dismissed', decision: 91 });
      });
      const wrapper = await twoLines();
      await wrapper.find('.suggestion-line .button.is-primary').trigger('click');
      await wrapper.findAll('.dropdown')[0]!.findAll('button.dropdown-item').at(-1)!.trigger('click');

      expect(api.applyLinkSuggestions).not.toHaveBeenCalled();
      expect(api.dismissLinkSuggestion).not.toHaveBeenCalled();
      expect(wrapper.findAll('.suggestion-line.is-draft')).toHaveLength(2);
      expect(wrapper.find('.box-toggle').text()).toContain('2 not saved');
      expect(wrapper.emitted('drafts')!.at(-1)).toEqual([2]);
      expect(wrapper.find('.save-bar').text()).toContain('Save 2 changes');
      expect(wrapper.find('.save-bar').text()).toContain('1 link: one version of the text · 1 dismissal');

      await save(wrapper);
      await flushPromises();
      expect(order).toEqual(['apply', 'dismiss']);
      expect(api.applyLinkSuggestions).toHaveBeenCalledWith(1, 'fr', 3, [{ id: 11 }]);
      expect(api.dismissLinkSuggestion).toHaveBeenCalledWith(12, undefined);
      expect(wrapper.findAll('.is-done')).toHaveLength(2);
      expect(wrapper.find('.save-bar').exists()).toBe(false);
      expect(wrapper.emitted('drafts')!.at(-1)).toEqual([0]);
      // one change for the list, both made
      const asked = wrapper.emitted('asked')!;
      expect(asked).toHaveLength(1);
      await expect(asked[0]![0]).resolves.toBe(true);
      expect(wrapper.emitted('changed')).toHaveLength(1);
    });

    it('sends nothing more once the box is gone in the middle of a save', async () => {
      let answered: (value: unknown) => void = () => {};
      api.applyLinkSuggestions.mockReturnValue(new ApiData(new Promise((resolve) => (answered = resolve)) as never));
      api.dismissLinkSuggestion.mockReturnValue(answer({ id: 12, outcome: 'dismissed', decision: 91 }));
      const wrapper = await twoLines();
      await wrapper.find('.suggestion-line .button.is-primary').trigger('click');
      await wrapper.findAll('.dropdown')[0]!.findAll('button.dropdown-item').at(-1)!.trigger('click');
      await save(wrapper);
      expect(api.applyLinkSuggestions).toHaveBeenCalled();

      // the list replaced while the apply is in flight: the dismissal, not sent yet, is not sent
      wrapper.unmount();
      answered({
        data: {
          document_id: 1,
          lang: 'fr',
          version: 4,
          versions: { from: 10, to: 12 },
          comment: '',
          applied: 1,
          corrected: 0,
          decisions: [{ suggestion: 11, decision: 90 }],
          suggestions: [{ ...second(), start: AGAIN + 7, end: AGAIN + 13 }],
        },
      });
      await flushPromises();
      expect(api.dismissLinkSuggestion).not.toHaveBeenCalled();
    });

    it('cancels a mark, or all of them, without a trace', async () => {
      const wrapper = await twoLines();
      await wrapper.find('.suggestion-line .button.is-primary').trigger('click');
      await wrapper.find('.draft-state button').trigger('click');
      expect(wrapper.find('.is-draft').exists()).toBe(false);

      await wrapper.findAll('.suggestion-line .button.is-primary')[0]!.trigger('click');
      await wrapper.findAll('.suggestion-line .button.is-primary')[0]!.trigger('click');
      expect(wrapper.findAll('.is-draft')).toHaveLength(2);
      await wrapper
        .findAll('.save-bar .button')
        .find((b) => b.text() === 'Discard')!
        .trigger('click');
      expect(wrapper.find('.is-draft').exists()).toBe(false);
      expect(api.applyLinkSuggestions).not.toHaveBeenCalled();
    });

    it('undoes a link saved: the suggestion back, as the new version has it', async () => {
      api.applyLinkSuggestions.mockReturnValue(applied());
      api.undoLinkSuggestion.mockReturnValue(
        answer({
          document_id: 1,
          lang: 'fr',
          version: 5,
          versions: { from: 12, to: 13 },
          comment: 'Liens internes annulés : 1',
          restored: 15,
          suggestions: [suggestion(15)],
        })
      );
      const wrapper = await opened(mount(LinkSuggestionBox, { props: { locale: locale() }, global: global() }));
      await applyFirst(wrapper);
      await flushPromises();

      await wrapper.find('.is-done .undo').trigger('click');
      await flushPromises();
      // the moderator's decision, at the version of the text the apply wrote
      expect(api.undoLinkSuggestion).toHaveBeenCalledWith(90, 4);
      expect(wrapper.find('.is-done').exists()).toBe(false);
      expect(wrapper.find('mark').text()).toBe('Galise');
      expect(wrapper.emitted('changed')).toHaveLength(2);

      // applied again from the new version
      api.applyLinkSuggestions.mockReturnValue(pending());
      await applyFirst(wrapper);
      expect(api.applyLinkSuggestions).toHaveBeenLastCalledWith(1, 'fr', 5, [{ id: 15 }]);
    });

    it('undoes a dismissal saved, without the version', async () => {
      api.dismissLinkSuggestion.mockReturnValue(answer({ id: 11, outcome: 'dismissed', decision: 91 }));
      api.undoLinkSuggestion.mockReturnValue(
        answer({
          document_id: 1,
          lang: 'fr',
          version: 3,
          versions: null,
          comment: null,
          restored: 16,
          suggestions: [suggestion(16)],
        })
      );
      const wrapper = await opened(mount(LinkSuggestionBox, { props: { locale: locale() }, global: global() }));
      await wrapper.find('button.dropdown-item').trigger('click');
      await save(wrapper);
      await flushPromises();

      await wrapper.find('.is-done .undo').trigger('click');
      await flushPromises();
      expect(api.undoLinkSuggestion).toHaveBeenCalledWith(91, undefined);
      expect(wrapper.find('.is-done').exists()).toBe(false);
      expect(wrapper.findAll('.suggestion-line')).toHaveLength(1);
    });

    it('drops the texts loaded when a dismissal taken back answers a version edited since', async () => {
      api.dismissLinkSuggestion.mockReturnValue(answer({ id: 11, outcome: 'dismissed', decision: 91 }));
      api.undoLinkSuggestion.mockReturnValue(
        answer({
          document_id: 1,
          lang: 'fr',
          version: 4,
          versions: null,
          comment: null,
          restored: 16,
          suggestions: [suggestion(16)],
        })
      );
      const wrapper = await opened(mount(LinkSuggestionBox, { props: { locale: locale() }, global: global() }));
      await wrapper.find('.more-context').trigger('click');
      await flushPromises();
      expect(api.getDocumentLinkSuggestions).toHaveBeenCalledTimes(1);
      await wrapper.find('button.dropdown-item').trigger('click');
      await save(wrapper);
      await flushPromises();

      // edited by someone else meanwhile: the texts of version 3 are not those of the positions of version 4
      await wrapper.find('.is-done .undo').trigger('click');
      await flushPromises();
      await wrapper.find('.more-context').trigger('click');
      await flushPromises();
      expect(api.getDocumentLinkSuggestions).toHaveBeenCalledTimes(2);
    });

    it('leaves out the duplicate links to remove of an older API', async () => {
      const suggestions = [suggestion(11), suggestion(12, { action: 'remove' as 'add' })];
      const wrapper = await opened(
        mount(LinkSuggestionBox, { props: { locale: locale({ suggestions }) }, global: global() })
      );
      expect(wrapper.findAll('.suggestion-line')).toHaveLength(1);
    });

    it('sends a link edited by someone else since to the history', async () => {
      api.applyLinkSuggestions.mockReturnValue(applied());
      api.undoLinkSuggestion.mockReturnValue(failure(409));
      const wrapper = await opened(mount(LinkSuggestionBox, { props: { locale: locale() }, global: global() }));
      await applyFirst(wrapper);
      await flushPromises();

      await wrapper.find('.is-done .undo').trigger('click');
      await flushPromises();
      const line = wrapper.find('.is-done');
      expect(line.text()).toContain('The text changed since: undo it from its history.');
      expect(line.find('a[href="/routes/history/1/fr"]').exists()).toBe(true);
      expect(line.find('.undo').attributes('disabled')).toBeDefined();
      await expect(wrapper.emitted('asked')![1]![0]).resolves.toBe(false);
    });

    it('undoes nothing while changes are marked, nor a decision made before by someone else', async () => {
      api.applyLinkSuggestions.mockReturnValue(
        applied({ suggestions: [{ ...second(), start: AGAIN + 7, end: AGAIN + 13 }] })
      );
      const wrapper = await twoLines();
      await applyFirst(wrapper);
      await flushPromises();
      await wrapper.find('.suggestion-line .button.is-primary').trigger('click');
      const undo = wrapper.find('.is-done .undo');
      expect(undo.attributes('disabled')).toBeDefined();
      expect(undo.attributes('title')).toBe('Save or discard the changes first');

      api.dismissLinkSuggestion.mockReturnValue(answer({ id: 12, outcome: 'dismissed', decision: null }));
      await wrapper.find('.draft-state button').trigger('click');
      await wrapper.find('button.dropdown-item').trigger('click');
      await save(wrapper);
      await flushPromises();
      expect(wrapper.findAll('.is-done')).toHaveLength(2);
      expect(wrapper.findAll('.is-done .undo')).toHaveLength(1);
    });
  });
});

const STATS = {
  days: 90,
  rules: [
    {
      rule: 'assoc_full',
      open: { high: 120, check: 0 },
      decisions: { applied: 47, corrected: 2, dismissed: 1, linked_by_contributor: 3, automatic: 0 },
      reverted: 0,
      moderators: 2,
      automatic_ready: false,
    },
    {
      rule: 'far_full',
      open: { high: 0, check: 40 },
      decisions: { applied: 0, corrected: 0, dismissed: 0, linked_by_contributor: 0, automatic: 0 },
      reverted: 0,
      moderators: 0,
      automatic_ready: false,
    },
  ],
  names: [{ key: 'bertol', decisions: 12, dismissed: 11, level: 'block', override: null }],
  runs: [
    {
      kind: 'incremental',
      started_at: '2026-12-18T02:00:00Z',
      duration: 75,
      locales: 210,
      added: 4,
      removed: 3,
      error: null,
    },
    {
      kind: 'full',
      started_at: '2026-12-14T01:00:00Z',
      duration: null,
      locales: null,
      added: null,
      removed: null,
      error: 'MemoryError',
    },
  ],
};

// opens the Quality dialog of the list
async function openQuality(wrapper: ReturnType<typeof mount>) {
  await wrapper
    .findAll('button')
    .find((b) => b.text() === 'Quality')!
    .trigger('click');
  await flushPromises();
}

describe('LinkSuggestionQuality', () => {
  it('shows the measures of the rules, the names dismissed and the runs', async () => {
    api.getLinkSuggestionStats.mockReturnValue(answer(STATS));
    const wrapper = mount(LinkSuggestionQuality, { props: { saveName: vi.fn() }, global: global() });
    await flushPromises();

    const rules = wrapper.findAll('.rules tbody tr');
    expect(rules).toHaveLength(2);
    // what the rule finds, under its name
    expect(rules[0]!.find('.rule-description').text()).toContain('The whole name of a document associated');
    // 47 applied of 50 decided
    expect(rules[0]!.find('.precision').text()).toBe('94 % (50)');
    // nothing decided: no precision
    expect(rules[1]!.find('.precision').text()).toBe('');
    expect(wrapper.find('.names tbody').text()).toContain('bertol');
    expect((wrapper.find('.names select').element as HTMLSelectElement).value).toBe('');

    const runs = wrapper.findAll('.runs tbody tr');
    expect(runs[0]!.text()).toContain('1 min 15 s');
    // the failed run in red, with its error
    expect(runs[1]!.find('.tag.is-danger').text()).toBe('failed');
    expect(runs[2]!.text()).toContain('MemoryError');
  });

  it('sets how a name is suggested through the list', async () => {
    api.getLinkSuggestionStats.mockReturnValue(answer(STATS));
    const saveName = vi.fn().mockResolvedValue('allow');
    const wrapper = mount(LinkSuggestionQuality, { props: { saveName }, global: global() });
    await flushPromises();

    await wrapper.find('.names select').setValue('allow');
    await flushPromises();
    expect(saveName).toHaveBeenCalledWith('bertol', 'allow');

    saveName.mockRejectedValue({ response: { status: 500 } });
    await wrapper.find('.names select').setValue('block');
    await flushPromises();
    // not saved: the choice saved before is shown again
    expect(wrapper.find('.names').text()).toContain('Not saved');
    expect((wrapper.find('.names select').element as HTMLSelectElement).value).toBe('allow');
  });

  it('reads the names again after a name save left unanswered', async () => {
    api.getLinkSuggestionStats.mockReturnValue(answer(STATS));
    const saveName = vi.fn().mockRejectedValue(new Error('Network Error'));
    const wrapper = mount(LinkSuggestionQuality, { props: { saveName }, global: global() });
    await flushPromises();

    // saved after all: the names read again show it
    const names = STATS.names.map((name) => (name.key === 'bertol' ? { ...name, override: 'block' } : name));
    api.getLinkSuggestionStats.mockReturnValue(answer({ ...STATS, names }));
    await wrapper.find('.names select').setValue('block');
    await flushPromises();
    expect(api.getLinkSuggestionStats).toHaveBeenCalledTimes(2);
    expect(wrapper.find('.names').text()).not.toContain('saved');
    expect((wrapper.find('.names select').element as HTMLSelectElement).value).toBe('block');

    // nor read again: neither saved nor not
    api.getLinkSuggestionStats.mockReturnValue(failure(503));
    await wrapper.find('.names select').setValue('allow');
    await flushPromises();
    expect(wrapper.find('.names').text()).toContain('May have been saved');
    expect(wrapper.find('.names').text()).not.toContain('Not saved');
  });

  it('takes no other choice of a name that may have been saved until the names are read again', async () => {
    api.getLinkSuggestionStats.mockReturnValue(answer(STATS));
    const saveName = vi.fn().mockRejectedValue(new Error('Network Error'));
    const wrapper = mount(LinkSuggestionQuality, { props: { saveName }, global: global() });
    await flushPromises();
    api.getLinkSuggestionStats.mockReturnValue(failure(503));
    await wrapper.find('.names select').setValue('block');
    await flushPromises();
    expect(wrapper.find('.names').text()).toContain('May have been saved');
    // the value shown may not be the one saved: no choice from it
    expect(wrapper.find('.names select').attributes('disabled')).toBeDefined();
    const refresh = () => wrapper.findAll('.names button').find((b) => b.text() === 'Refresh')!;

    // still not read: still told so
    await refresh().trigger('click');
    await flushPromises();
    expect(wrapper.find('.names').text()).toContain('May have been saved');
    expect(wrapper.find('.names select').attributes('disabled')).toBeDefined();

    // read: the choice saved, and another one possible
    const names = STATS.names.map((name) => (name.key === 'bertol' ? { ...name, override: 'block' } : name));
    api.getLinkSuggestionStats.mockReturnValue(answer({ ...STATS, names }));
    await refresh().trigger('click');
    await flushPromises();
    expect(wrapper.find('.names').text()).not.toContain('May have been saved');
    expect(wrapper.find('.names select').attributes('disabled')).toBeUndefined();
    expect((wrapper.find('.names select').element as HTMLSelectElement).value).toBe('block');
    expect(saveName).toHaveBeenCalledTimes(1);
  });

  it('clears every may-have-been-saved marker once the names are read again', async () => {
    const names = [
      { key: 'bertol', decisions: 12, dismissed: 11, level: 'block', override: null },
      { key: 'plan', decisions: 6, dismissed: 4, level: 'check', override: null },
    ];
    api.getLinkSuggestionStats.mockReturnValue(answer({ ...STATS, names: names.map((name) => ({ ...name })) }));
    const saveName = vi.fn().mockRejectedValue(new Error('Network Error'));
    const wrapper = mount(LinkSuggestionQuality, { props: { saveName }, global: global() });
    await flushPromises();
    const selects = () => wrapper.findAll('.names select');

    // bertol left unanswered, and not read again
    api.getLinkSuggestionStats.mockReturnValue(failure(503));
    await selects()[0]!.setValue('block');
    await flushPromises();
    expect(wrapper.find('.names').text()).toContain('May have been saved');

    // plan left unanswered, read again: the reading tells bertol's choice too
    api.getLinkSuggestionStats.mockReturnValue(
      answer({ ...STATS, names: names.map((name) => ({ ...name, override: name.key === 'bertol' ? 'block' : null })) })
    );
    await selects()[1]!.setValue('allow');
    await flushPromises();
    expect(wrapper.find('.names').text()).not.toContain('May have been saved');
    expect((selects()[0]!.element as HTMLSelectElement).value).toBe('block');
  });

  it('does not show the names read before others already shown', async () => {
    const names = [
      { key: 'bertol', decisions: 12, dismissed: 11, level: 'block', override: null },
      { key: 'plan', decisions: 6, dismissed: 4, level: 'check', override: null },
    ];
    const read = (bertol: string | null, plan: string | null) => ({
      data: {
        ...STATS,
        names: [
          { ...names[0], override: bertol },
          { ...names[1], override: plan },
        ],
      },
    });
    api.getLinkSuggestionStats.mockReturnValue(answer({ ...STATS, names: names.map((name) => ({ ...name })) }));
    const saveName = vi.fn().mockRejectedValue(new Error('Network Error'));
    const wrapper = mount(LinkSuggestionQuality, { props: { saveName }, global: global() });
    await flushPromises();
    const selects = () => wrapper.findAll('.names select');
    const reading = () => {
      let resolve: (value: unknown) => void = () => {};
      api.getLinkSuggestionStats.mockReturnValue(new ApiData(new Promise((done) => (resolve = done)) as never));
      return resolve;
    };

    const first = reading();
    await selects()[0]!.setValue('block');
    await flushPromises();
    const second = reading();
    await selects()[1]!.setValue('allow');
    await flushPromises();

    // the later reading answers first, then the earlier one, made before plan was saved
    second(read('block', 'allow'));
    await flushPromises();
    first(read('block', null));
    await flushPromises();
    expect((selects()[0]!.element as HTMLSelectElement).value).toBe('block');
    expect((selects()[1]!.element as HTMLSelectElement).value).toBe('allow');
    expect(wrapper.find('.names').text()).not.toContain('May have been saved');
  });

  describe('with names read again in between', () => {
    const names = [
      { key: 'bertol', decisions: 12, dismissed: 11, level: 'block', override: null },
      { key: 'plan', decisions: 6, dismissed: 4, level: 'check', override: null },
    ];
    const read = (bertol: string | null, plan: string | null) => ({
      data: {
        ...STATS,
        names: [
          { ...names[0], override: bertol },
          { ...names[1], override: plan },
        ],
      },
    });
    const pending = () => {
      let resolve: (value: unknown) => void = () => {};
      api.getLinkSuggestionStats.mockReturnValue(new ApiData(new Promise((done) => (resolve = done)) as never));
      return resolve;
    };
    const mountWith = async (
      saveName: (key: string, action: LinkSuggestionNameAction | null) => Promise<LinkSuggestionNameAction | null>
    ) => {
      api.getLinkSuggestionStats.mockReturnValue(answer(read(null, null).data));
      const wrapper = mount(LinkSuggestionQuality, { props: { saveName }, global: global() });
      await flushPromises();
      return { wrapper, selects: () => wrapper.findAll('.names select') };
    };

    it('keeps telling a choice may have been saved after a reading started before it', async () => {
      const { wrapper, selects } = await mountWith(vi.fn().mockRejectedValue(new Error('Network Error')));
      const planRead = pending();
      await selects()[1]!.setValue('allow');
      await flushPromises();
      // bertol sent after plan's reading started, and not read again
      api.getLinkSuggestionStats.mockReturnValue(failure(503));
      await selects()[0]!.setValue('allow');
      await flushPromises();

      planRead(read(null, 'allow'));
      await flushPromises();
      expect(wrapper.findAll('.names tbody tr')[0]!.text()).toContain('May have been saved');
    });

    it('shows a later reading rather than a choice saved before it', async () => {
      const saveName = vi
        .fn()
        .mockRejectedValueOnce(new Error('Network Error'))
        .mockResolvedValueOnce('allow')
        .mockRejectedValueOnce(new Error('Network Error'));
      const { selects } = await mountWith(saveName);
      const planRead = pending();
      await selects()[1]!.setValue('allow');
      await flushPromises();
      // bertol saved while plan is read again, then set again without an answer, and read again
      await selects()[0]!.setValue('allow');
      await flushPromises();
      api.getLinkSuggestionStats.mockReturnValue(answer(read('block', 'allow').data));
      await selects()[0]!.setValue('block');
      await flushPromises();
      expect((selects()[0]!.element as HTMLSelectElement).value).toBe('block');

      planRead(read(null, 'allow'));
      await flushPromises();
      expect((selects()[0]!.element as HTMLSelectElement).value).toBe('block');
    });
  });

  it.each([
    ['the later reading first', true],
    ['the failed reading first', false],
  ])('clears a may-have-been-saved marker covered by a later reading, %s', async (_, laterFirst) => {
    const names = [
      { key: 'bertol', decisions: 12, dismissed: 11, level: 'block', override: null },
      { key: 'plan', decisions: 6, dismissed: 4, level: 'check', override: null },
    ];
    const read = (bertol: string | null, plan: string | null) => ({
      data: {
        ...STATS,
        names: [
          { ...names[0], override: bertol },
          { ...names[1], override: plan },
        ],
      },
    });
    const pending = () => {
      const reading: { resolve: (value: unknown) => void; reject: (error: unknown) => void } = {
        resolve: () => {},
        reject: () => {},
      };
      api.getLinkSuggestionStats.mockReturnValue(
        new ApiData(
          new Promise((resolve, reject) => {
            reading.resolve = resolve;
            reading.reject = reject;
          }) as never
        )
      );
      return reading;
    };
    api.getLinkSuggestionStats.mockReturnValue(answer(read(null, null).data));
    const saveName = vi.fn().mockRejectedValue(new Error('Network Error'));
    const wrapper = mount(LinkSuggestionQuality, { props: { saveName }, global: global() });
    await flushPromises();
    const selects = () => wrapper.findAll('.names select');
    // bertol left unanswered, not read again
    api.getLinkSuggestionStats.mockReturnValue(failure(503));
    await selects()[0]!.setValue('block');
    await flushPromises();
    expect(wrapper.find('.names').text()).toContain('May have been saved');

    // no other choice of bertol before reading again: read again (Refresh), then plan, read after it: two readings
    expect(selects()[0]!.attributes('disabled')).toBeDefined();
    const bertolRead = pending();
    await wrapper
      .findAll('.names button')
      .find((b) => b.text() === 'Refresh')!
      .trigger('click');
    await flushPromises();
    const planRead = pending();
    await selects()[1]!.setValue('allow');
    await flushPromises();
    // the first reading, bertol's after its answer, the Refresh and plan's after its answer
    expect(api.getLinkSuggestionStats).toHaveBeenCalledTimes(4);
    expect(saveName).toHaveBeenCalledTimes(2);

    if (laterFirst) {
      planRead.resolve(read('allow', 'allow'));
      await flushPromises();
      bertolRead.reject({ response: { status: 503 } });
    } else {
      bertolRead.reject({ response: { status: 503 } });
      await flushPromises();
      planRead.resolve(read('allow', 'allow'));
    }
    await flushPromises();
    expect((selects()[0]!.element as HTMLSelectElement).value).toBe('allow');
    expect(wrapper.find('.names').text()).not.toContain('May have been saved');
  });

  it('tells a choice may have been saved after a reading started before its answer', async () => {
    const names = [
      { key: 'bertol', decisions: 12, dismissed: 11, level: 'block', override: null },
      { key: 'plan', decisions: 6, dismissed: 4, level: 'check', override: null },
    ];
    api.getLinkSuggestionStats.mockReturnValue(answer({ ...STATS, names: names.map((name) => ({ ...name })) }));
    let unanswered: (error: unknown) => void = () => {};
    const saveName = vi
      .fn()
      .mockReturnValueOnce(new Promise((_, reject) => (unanswered = reject)))
      .mockRejectedValueOnce(new Error('Network Error'));
    const wrapper = mount(LinkSuggestionQuality, { props: { saveName }, global: global() });
    await flushPromises();
    const selects = () => wrapper.findAll('.names select');
    // bertol sent; plan left unanswered and read again, while bertol waits for its answer
    await selects()[0]!.setValue('allow');
    await selects()[1]!.setValue('allow');
    await flushPromises();

    // bertol without an answer, not read again: the reading shown started before that answer
    api.getLinkSuggestionStats.mockReturnValue(failure(503));
    unanswered(new Error('Network Error'));
    await flushPromises();
    expect(wrapper.findAll('.names tbody tr')[0]!.text()).toContain('May have been saved');
  });

  it('keeps a choice saved while the names are read again', async () => {
    const names = [
      { key: 'bertol', decisions: 12, dismissed: 11, level: 'block', override: null },
      { key: 'plan', decisions: 6, dismissed: 4, level: 'check', override: null },
    ];
    api.getLinkSuggestionStats.mockReturnValue(answer({ ...STATS, names: names.map((name) => ({ ...name })) }));
    let saved: (value: unknown) => void = () => {};
    const saveName = vi
      .fn()
      .mockRejectedValueOnce(new Error('Network Error'))
      .mockReturnValueOnce(new Promise((resolve) => (saved = resolve)));
    const wrapper = mount(LinkSuggestionQuality, { props: { saveName }, global: global() });
    await flushPromises();

    // the names read again for bertol, read before plan is saved
    let read: (value: unknown) => void = () => {};
    api.getLinkSuggestionStats.mockReturnValue(new ApiData(new Promise((resolve) => (read = resolve)) as never));
    const selects = () => wrapper.findAll('.names select');
    await selects()[0]!.setValue('block');
    await selects()[1]!.setValue('allow');
    await flushPromises();
    saved('allow');
    await flushPromises();
    // read before plan was saved: its former choice
    read({ data: { ...STATS, names: names.map((name) => ({ ...name })) } });
    await flushPromises();

    expect((selects()[1]!.element as HTMLSelectElement).value).toBe('allow');
  });

  it('loads the list again once closed after a name was set', async () => {
    api.getLinkSuggestions.mockReturnValue(answer({ total: 1, counts: { high: 1 }, locales: [locale()] }));
    api.getLinkSuggestionStats.mockReturnValue(answer(STATS));
    const wrapper = mount(LinkSuggestions, { global: global() });
    await flushPromises();
    expect(api.getLinkSuggestions).toHaveBeenCalledTimes(1);

    await openQuality(wrapper);
    const dialog = wrapper.findComponent(LinkSuggestionQuality);
    // closed without a change: the list stays
    await dialog.findAll('button').at(-1)!.trigger('click');
    await flushPromises();
    expect(wrapper.findComponent(LinkSuggestionQuality).exists()).toBe(false);
    expect(api.getLinkSuggestions).toHaveBeenCalledTimes(1);

    await openQuality(wrapper);
    api.setLinkSuggestionName.mockReturnValue(answer({ key: 'bertol', action: 'allow' }));
    await wrapper.findComponent(LinkSuggestionQuality).find('.names select').setValue('allow');
    await flushPromises();
    expect(api.setLinkSuggestionName).toHaveBeenCalledWith('bertol', 'allow');
    // the list loads again once the dialog is closed, not before
    expect(api.getLinkSuggestions).toHaveBeenCalledTimes(1);
    await wrapper.findComponent(LinkSuggestionQuality).findAll('button').at(-1)!.trigger('click');
    await flushPromises();
    expect(api.getLinkSuggestions).toHaveBeenCalledTimes(2);
    expect(api.getLinkSuggestionRules).toHaveBeenCalledTimes(2);
  });

  it('asks before a name changed loads the list again over changes marked, not saved', async () => {
    api.getLinkSuggestions.mockReturnValue(answer({ total: 40, counts: { high: 40 }, locales: [locale()] }));
    api.getLinkSuggestionStats.mockReturnValue(answer(STATS));
    const confirm = vi.fn(() => false);
    vi.stubGlobal('confirm', confirm);
    const wrapper = mount(LinkSuggestions, { global: global() });
    await flushPromises();
    const box = await opened(wrapper.findComponent(LinkSuggestionBox));
    await box.find('.suggestion-line .button.is-primary').trigger('click');

    await openQuality(wrapper);
    api.setLinkSuggestionName.mockReturnValue(answer({ key: 'bertol', action: 'allow' }));
    await wrapper.findComponent(LinkSuggestionQuality).find('.names select').setValue('allow');
    await flushPromises();
    await wrapper.findComponent(LinkSuggestionQuality).findAll('button').at(-1)!.trigger('click');
    await flushPromises();
    // refused: the list and the mark kept, the rules read again
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(api.getLinkSuggestions).toHaveBeenCalledTimes(1);
    expect(api.getLinkSuggestionRules).toHaveBeenCalledTimes(2);
    expect(wrapper.find('.is-draft').exists()).toBe(true);
    // More does not go on from an offset of the list before the name: it loads it again, once accepted
    const more = () => wrapper.findAll('button').find((b) => b.text() === 'More')!;
    await more().trigger('click');
    await flushPromises();
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(api.getLinkSuggestions).toHaveBeenCalledTimes(1);
    confirm.mockReturnValue(true);
    await more().trigger('click');
    await flushPromises();
    expect(api.getLinkSuggestions).toHaveBeenLastCalledWith(0, 30, expect.anything());
    expect(api.getLinkSuggestions).toHaveBeenCalledTimes(2);
    expect(wrapper.find('.is-draft').exists()).toBe(false);

    // a mark again, the name accepted this time: the list loads again at once
    await (
      await opened(wrapper.findComponent(LinkSuggestionBox))
    )
      .find('.suggestion-line .button.is-primary')
      .trigger('click');
    await openQuality(wrapper);
    await wrapper.findComponent(LinkSuggestionQuality).find('.names select').setValue('block');
    await flushPromises();
    await wrapper.findComponent(LinkSuggestionQuality).findAll('button').at(-1)!.trigger('click');
    await flushPromises();
    expect(confirm).toHaveBeenCalledTimes(4);
    expect(api.getLinkSuggestions).toHaveBeenCalledTimes(3);
    vi.unstubAllGlobals();
  });

  it('offers to load a list of one page again once kept over a name changed', async () => {
    api.getLinkSuggestions.mockReturnValue(answer({ total: 1, counts: { high: 1 }, locales: [locale()] }));
    api.getLinkSuggestionStats.mockReturnValue(answer(STATS));
    const confirm = vi.fn(() => false);
    vi.stubGlobal('confirm', confirm);
    const wrapper = mount(LinkSuggestions, { global: global() });
    await flushPromises();
    const box = await opened(wrapper.findComponent(LinkSuggestionBox));
    await box.find('.suggestion-line .button.is-primary').trigger('click');
    expect(wrapper.find('.outdated').exists()).toBe(false);

    await openQuality(wrapper);
    api.setLinkSuggestionName.mockReturnValue(answer({ key: 'bertol', action: 'allow' }));
    await wrapper.findComponent(LinkSuggestionQuality).find('.names select').setValue('allow');
    await flushPromises();
    await wrapper.findComponent(LinkSuggestionQuality).findAll('button').at(-1)!.trigger('click');
    await flushPromises();
    // no More on a single page: the notice loads it again, once the marks may go
    expect(wrapper.findAll('button').some((b) => b.text() === 'More')).toBe(false);
    await wrapper.find('.outdated button').trigger('click');
    await flushPromises();
    expect(api.getLinkSuggestions).toHaveBeenCalledTimes(1);
    confirm.mockReturnValue(true);
    await wrapper.find('.outdated button').trigger('click');
    await flushPromises();
    expect(api.getLinkSuggestions).toHaveBeenCalledTimes(2);
    expect(wrapper.find('.outdated').exists()).toBe(false);
    vi.unstubAllGlobals();
  });

  it('loads the list again when a name is saved after the dialog was closed', async () => {
    api.getLinkSuggestions.mockReturnValue(answer({ total: 1, counts: { high: 1 }, locales: [locale()] }));
    api.getLinkSuggestionStats.mockReturnValue(answer(STATS));
    let saved: (value: unknown) => void = () => undefined;
    api.setLinkSuggestionName.mockReturnValue(new Promise((resolve) => (saved = resolve)));
    const wrapper = mount(LinkSuggestions, { global: global() });
    await flushPromises();

    await openQuality(wrapper);
    await wrapper.findComponent(LinkSuggestionQuality).find('.names select').setValue('block');
    await wrapper.findComponent(LinkSuggestionQuality).findAll('button').at(-1)!.trigger('click');
    await flushPromises();
    // closed before the answer: nothing changed yet, and the dialog opens again once saved, to show it
    expect(api.getLinkSuggestions).toHaveBeenCalledTimes(1);
    const quality = () => wrapper.findAll('button').find((b) => b.text() === 'Quality')!;
    expect(quality().attributes('disabled')).toBeDefined();

    saved({ data: { key: 'bertol', action: 'block' } });
    await flushPromises();
    expect(api.getLinkSuggestions).toHaveBeenCalledTimes(2);
    expect(api.getLinkSuggestionRules).toHaveBeenCalledTimes(2);
    expect(quality().attributes('disabled')).toBeUndefined();
  });

  it('loads the list again when a name save is left unanswered, not when refused', async () => {
    api.getLinkSuggestions.mockReturnValue(answer({ total: 1, counts: { high: 1 }, locales: [locale()] }));
    api.getLinkSuggestionStats.mockReturnValue(answer(STATS));
    const wrapper = mount(LinkSuggestions, { global: global() });
    await flushPromises();
    await openQuality(wrapper);
    const dialog = wrapper.findComponent(LinkSuggestionQuality);

    api.setLinkSuggestionName.mockReturnValue(failure(500));
    await dialog.find('.names select').setValue('block');
    await flushPromises();
    expect(dialog.find('.names').text()).toContain('Not saved');
    wrapper.findComponent(LinkSuggestionQuality).vm.$emit('close');
    await flushPromises();
    // refused: nothing to load again
    expect(api.getLinkSuggestions).toHaveBeenCalledTimes(1);

    await openQuality(wrapper);
    api.setLinkSuggestionName.mockReturnValue(new ApiData(Promise.reject(new Error('Network Error'))));
    await wrapper.findComponent(LinkSuggestionQuality).find('.names select').setValue('block');
    await flushPromises();
    wrapper.findComponent(LinkSuggestionQuality).vm.$emit('close');
    await flushPromises();
    expect(api.getLinkSuggestions).toHaveBeenCalledTimes(2);
  });

  it('keeps the rules of the last request only', async () => {
    let first: (value: unknown) => void = () => undefined;
    api.getLinkSuggestionRules
      .mockReturnValueOnce(new Promise((resolve) => (first = resolve)))
      .mockReturnValueOnce(answer({ rules: [{ rule: 'assoc_full', open: { high: 2 } }] }));
    api.getLinkSuggestions.mockReturnValue(answer({ total: 1, counts: { high: 1 }, locales: [locale()] }));
    api.getLinkSuggestionStats.mockReturnValue(answer(STATS));
    const wrapper = mount(LinkSuggestions, { global: global() });
    await flushPromises();
    await openQuality(wrapper);
    api.setLinkSuggestionName.mockReturnValue(answer({ key: 'bertol', action: 'allow' }));
    await wrapper.findComponent(LinkSuggestionQuality).find('.names select').setValue('allow');
    await flushPromises();
    // closed after a change: the rules are asked again
    wrapper.findComponent(LinkSuggestionQuality).vm.$emit('close');
    await flushPromises();
    expect(api.getLinkSuggestionRules).toHaveBeenCalledTimes(2);
    const counted = wrapper.html();

    // the first answer, older, comes last: it is dropped
    first({ data: { rules: [{ rule: 'assoc_full', open: { high: 9 } }] } });
    await flushPromises();
    expect(wrapper.html()).toBe(counted);
    expect(wrapper.find('#link-suggestions-rule').text()).toContain('assoc_full (2)');
  });
});
