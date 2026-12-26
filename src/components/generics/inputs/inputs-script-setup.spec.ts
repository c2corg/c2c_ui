// the inputs moved to <script setup lang="ts"> by hand: what their scripts do
import { flushPromises, mount } from '@vue/test-utils';
import dayjs from 'dayjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, defineComponent, nextTick } from 'vue';
import { createMemoryHistory, createRouter, createWebHistory } from 'vue-router';

import InputAddress from './InputAddress.vue';
import InputAutocomplete from './InputAutocomplete.vue';
import InputDate from './InputDate.vue';
import InputDatetime from './InputDatetime.vue';
import InputDocument from './InputDocument.vue';
import InputMarkdown from './InputMarkdown.vue';
import InputRadioButton from './InputRadioButton.vue';

import { ApiData } from '@/js/apis/BaseApi';
import c2c from '@/js/apis/c2c';
import photon from '@/js/apis/photon';

const globalProperties = {
  $gettext: (text: string) => text,
  $filters: { uppercaseFirstLetter: (text: string) => text },
  $language: { current: 'fr' },
  $user: { isLogged: false },
  $documentUtils: {
    isInArray: (array: { document_id: number }[], document: { document_id: number }) =>
      array.some((item) => item.document_id === document.document_id),
    getLocaleSmart: (document: { locales?: { title: string }[] }) => document.locales?.[0],
    getDocumentTitle: (document: { locales?: { title: string }[] }) => document.locales?.[0]?.title ?? '',
  },
  $dateUtils: {
    parseDate: (value: string) => dayjs(value).toDate(),
    toLocalizedString: (value: Date, format: string) => dayjs(value).format(format),
  },
} as never;
const global = { config: { globalProperties }, stubs: { FaIcon: true, DocumentTitle: true } };

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('InputDatetime', () => {
  const mountDatetime = () =>
    mount(InputDatetime, {
      props: { modelValue: dayjs('2026-07-14T08:30:00').format() },
      global: { ...global, components: { InputDate } },
    });

  it('shows the date, the hour and the minute of the value', () => {
    const wrapper = mountDatetime();

    expect((wrapper.find('input[type=date]').element as HTMLInputElement).value).toBe('2026-07-14');
    const [hour, minute] = wrapper.findAll('select');
    expect((hour.element as HTMLSelectElement).value).toBe('8');
    expect((minute.element as HTMLSelectElement).value).toBe('30');
  });

  it('emits the value with the chosen hour, or the chosen date', async () => {
    const wrapper = mountDatetime();

    await wrapper.findAll('select')[0].setValue('17');
    await wrapper.find('input[type=date]').setValue('2026-07-20');

    const emitted = wrapper.emitted('update:modelValue')!.map(([value]) => dayjs(value as string));
    expect(emitted[0].format('YYYY-MM-DD HH:mm')).toBe('2026-07-14 17:30');
    expect(emitted[1].format('YYYY-MM-DD')).toBe('2026-07-20');
  });
});

describe('InputRadioButton', () => {
  const options = [
    { value: 'car', text: 'Car' },
    { value: 'train', text: 'Train' },
  ];

  it('emits its default value once mounted, then the chosen one', async () => {
    const wrapper = mount(InputRadioButton, { props: { options, defaultValue: 'car' } });
    expect(wrapper.emitted('update:modelValue')).toEqual([['car']]);

    await wrapper.findAll('input')[1].setValue(true);
    expect(wrapper.emitted('update:modelValue')).toEqual([['car'], ['train']]);
  });

  it('follows the model value, and shows why an option is disabled', async () => {
    const wrapper = mount(InputRadioButton, {
      props: { options, modelValue: 'car', disabledOptions: [{ value: 'train', reason: 'No station' }] },
    });

    await wrapper.setProps({ modelValue: 'train' });
    expect((wrapper.findAll('input')[1].element as HTMLInputElement).checked).toBe(true);
    expect(wrapper.findAll('input')[1].attributes('disabled')).toBeDefined();
    expect(wrapper.text()).toContain('No station');
  });
});

describe('InputAutocomplete', () => {
  it('fetches the suggestions after a pause, and emits the chosen one', async () => {
    vi.useFakeTimers();
    const fetchSuggestions = vi.fn(async () => [{ name: 'Chamonix' }, { name: 'Chambéry' }]);
    const wrapper = mount(InputAutocomplete, {
      props: { fetchSuggestions, formatSuggestion: (s: { name: string }) => s.name, limit: 5 },
    });

    await wrapper.find('input').setValue('Cham');
    expect(fetchSuggestions).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(300);
    expect(fetchSuggestions).toHaveBeenCalledWith('Cham', 5);

    const items = wrapper.findAll('li');
    expect(items.map((item) => item.text())).toEqual(['Chamonix', 'Chambéry']);
    await items[1].trigger('mousedown');

    expect(wrapper.emitted('update:props')).toEqual([[{ name: 'Chambéry' }]]);
    expect((wrapper.find('input').element as HTMLInputElement).value).toBe('Chambéry');
  });
});

// the layout of the app: the desktop one, or the phone one (a phone held upright) when `phone`
const stubShell = (phone: boolean) =>
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('prefers-color-scheme') ? false : !phone,
    addEventListener: () => {},
  }));

describe('InputDocument', () => {
  beforeEach(() => stubShell(false));
  afterEach(() => vi.unstubAllGlobals());

  const routes = [
    { document_id: 1, type: 'r' },
    { document_id: 2, type: 'r' },
  ];
  const mountInput = (props: Record<string, unknown>) =>
    mount(InputDocument, {
      props: { documentType: 'route', ...props },
      global: { ...global, stubs: { ...global.stubs, Activities: true, IconHeightDiffUp: true } },
      attachTo: document.body,
    });
  const search = async (wrapper: ReturnType<typeof mountInput>, text = 'Arête') => {
    vi.useFakeTimers();
    vi.spyOn(c2c, 'search').mockReturnValue(
      new ApiData(Promise.resolve({ data: { routes: { documents: routes } } } as never))
    );
    await wrapper.find('input').setValue(text);
    await vi.advanceTimersByTimeAsync(300);
    await flushPromises();
  };

  it('searches the documents of its type', async () => {
    const wrapper = mountInput({});
    await search(wrapper);

    expect(c2c.search).toHaveBeenCalledWith({ q: 'Arête', t: 'r', limit: 7, l: 'fr', pl: 'fr' });
    expect(wrapper.findAll('.dropdown-item-option')).toHaveLength(2);
    expect(wrapper.emitted('load-options')).toHaveLength(1);
  });

  it('proposes the waypoints of the type asked only, among more results', async () => {
    const wrapper = mountInput({ documentType: 'waypoint', waypointType: 'access', inputId: 'the-access' });
    expect(wrapper.find('input').attributes('id')).toBe('the-access');
    vi.useFakeTimers();
    const documents = Array.from({ length: 20 }, (_, i) => ({
      document_id: i + 1,
      type: 'w',
      waypoint_type: i < 10 ? 'hut' : 'access',
    }));
    vi.spyOn(c2c, 'search').mockReturnValue(
      new ApiData(Promise.resolve({ data: { waypoints: { documents } } } as never))
    );
    await wrapper.find('input').setValue('berarde');
    await vi.advanceTimersByTimeAsync(300);
    await flushPromises();
    expect(c2c.search).toHaveBeenCalledWith({ q: 'berarde', t: 'w', limit: 50, l: 'fr', pl: 'fr' });
    const options = wrapper.findAll('.dropdown-item-option');
    expect(options).toHaveLength(7);
    await options[0]!.trigger('mousedown');
    expect(wrapper.emitted('update:modelValue')![0]).toEqual([documents[10]]);
  });

  it('searches a name of two characters holding a digit, not two letters', async () => {
    const wrapper = mountInput({});
    await search(wrapper, 'K2');
    expect(c2c.search).toHaveBeenCalledWith({ q: 'K2', t: 'r', limit: 7, l: 'fr', pl: 'fr' });

    vi.mocked(c2c.search).mockClear();
    await search(wrapper, 'Bu');
    expect(c2c.search).not.toHaveBeenCalled();
  });

  it('searches the word a phone keyboard is still composing', async () => {
    const wrapper = mountInput({});
    vi.useFakeTimers();
    vi.spyOn(c2c, 'search').mockReturnValue(
      new ApiData(Promise.resolve({ data: { routes: { documents: routes } } } as never))
    );
    const input = wrapper.find('input');
    await input.trigger('compositionstart');
    (input.element as HTMLInputElement).value = 'dibona';
    await input.trigger('input');
    await vi.advanceTimersByTimeAsync(300);
    await flushPromises();

    expect(c2c.search).toHaveBeenCalledWith({ q: 'dibona', t: 'r', limit: 7, l: 'fr', pl: 'fr' });
  });

  it('drops the answer of a search typed before the last one', async () => {
    const wrapper = mountInput({});
    vi.useFakeTimers();
    let answerFirst: (value: unknown) => void = () => {};
    vi.spyOn(c2c, 'search')
      .mockReturnValueOnce(new ApiData(new Promise((resolve) => (answerFirst = resolve)) as never))
      .mockReturnValueOnce(new ApiData(Promise.resolve({ data: { routes: { documents: routes } } } as never)));
    const input = wrapper.find('input');
    await input.setValue('dibo');
    await vi.advanceTimersByTimeAsync(300);
    await input.setValue('dibona');
    await vi.advanceTimersByTimeAsync(300);
    await flushPromises();
    answerFirst({ data: { routes: { documents: [{ document_id: 3, type: 'r' }] } } });
    await flushPromises();

    expect(wrapper.emitted('load-options')).toEqual([[{ routes: { documents: routes }, profiles: undefined }]]);
  });

  it('drops the answer of a search once the text changed, before the next search starts', async () => {
    const wrapper = mountInput({});
    vi.useFakeTimers();
    let answer: (value: unknown) => void = () => {};
    vi.spyOn(c2c, 'search').mockReturnValue(new ApiData(new Promise((resolve) => (answer = resolve)) as never));
    const input = wrapper.find('input');
    await input.setValue('dibona');
    await vi.advanceTimersByTimeAsync(300);
    await input.setValue('');
    answer({ data: { routes: { documents: routes } } });
    await flushPromises();

    expect(wrapper.emitted('load-options')).toBeUndefined();
  });

  it('lists the results as links to the documents, picked by a plain click only', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: { template: '<div />' } },
        { path: '/routes/:id', name: 'route', component: { template: '<div />' } },
      ],
    });
    await router.push('/');
    const wrapper = mount(InputDocument, {
      props: { documentType: 'route', linkOptions: true },
      global: {
        ...global,
        plugins: [router],
        config: {
          globalProperties: {
            ...(globalProperties as object),
            $documentUtils: {
              ...(globalProperties as { $documentUtils: object }).$documentUtils,
              getDocumentType: () => 'route',
            },
          } as never,
        },
        stubs: { ...global.stubs, Activities: true, IconHeightDiffUp: true },
      },
      attachTo: document.body,
    });
    await search(wrapper);

    const links = wrapper.findAll('a.dropdown-item-option');
    expect(links.map((link) => link.attributes('href'))).toEqual(['/routes/1', '/routes/2']);
    // Ctrl+click and middle click are the browser's: nothing is picked
    await links[0].trigger('click', { ctrlKey: true });
    await links[0].trigger('click', { button: 1 });
    expect(wrapper.emitted('update:modelValue')).toBeUndefined();
    // a plain click picks it, the parent goes there: the link is not followed too (one navigation)
    const push = vi.spyOn(router, 'push');
    const plain = new MouseEvent('click', { bubbles: true, cancelable: true });
    links[1].element.dispatchEvent(plain);
    expect(plain.defaultPrevented).toBe(true);
    expect(push).not.toHaveBeenCalled();
    expect(wrapper.emitted('update:modelValue')).toEqual([[routes[1]]]);
  });

  it('adds and removes the chosen documents of a multiple input', async () => {
    const wrapper = mountInput({ multiple: true, modelValue: [routes[0]] });
    await search(wrapper);

    await wrapper.findAll('.dropdown-item-option')[1].trigger('mousedown');
    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual([[routes[0], routes[1]]]);
    expect(wrapper.emitted('add')).toEqual([[routes[1]]]);

    await search(wrapper);
    await wrapper.findAll('.dropdown-item-option')[0].trigger('mousedown');
    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual([[]]);
  });

  it('lets the keyboard reach and pick a result that is not a link', async () => {
    const wrapper = mountInput({});
    await search(wrapper);

    const options = wrapper.findAll('.dropdown-item-option');
    expect(options.map((option) => option.attributes('tabindex'))).toEqual(['0', '0']);
    // Down from the input to the first result, Down again to the next one, Up back
    await wrapper.find('input').trigger('keydown', { key: 'ArrowDown' });
    expect(document.activeElement).toBe(options[0].element);
    await options[0].trigger('keydown', { key: 'ArrowDown' });
    expect(document.activeElement).toBe(options[1].element);
    await options[1].trigger('keydown', { key: 'ArrowUp' });
    expect(document.activeElement).toBe(options[0].element);
    // another key does nothing; Enter picks it
    await options[0].trigger('keydown', { key: 'a' });
    expect(wrapper.emitted('add')).toBeUndefined();
    await options[0].trigger('keydown', { key: 'Enter' });
    expect(wrapper.emitted('add')).toEqual([[routes[0]]]);
  });

  it('picks a result that is not a link with Space too', async () => {
    const wrapper = mountInput({ multiple: true, modelValue: [] });
    await search(wrapper);

    const space = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
    wrapper.findAll('.dropdown-item-option')[1].element.dispatchEvent(space);
    // not a scroll of the list
    expect(space.defaultPrevented).toBe(true);
    expect(wrapper.emitted('add')).toEqual([[routes[1]]]);
  });

  it('shows the area of each waypoint and route: its range, else its province, else its country', async () => {
    const area = (document_id: number, area_type: string, title: string) => ({
      document_id,
      type: 'a',
      area_type,
      locales: [{ lang: 'fr', title }],
    });
    const waypoints = [
      {
        document_id: 3,
        type: 'w',
        waypoint_type: 'summit',
        elevation: 2395,
        areas: [area(10, 'country', 'France'), area(11, 'admin_limits', 'Isère'), area(12, 'range', 'Belledonne')],
      },
      {
        document_id: 4,
        type: 'w',
        waypoint_type: 'summit',
        areas: [area(10, 'country', 'France'), area(11, 'admin_limits', 'Isère')],
      },
      { document_id: 5, type: 'w', waypoint_type: 'summit', areas: [area(10, 'country', 'France')] },
      { document_id: 6, type: 'w', waypoint_type: 'summit' },
      {
        document_id: 7,
        type: 'r',
        activities: ['skitouring'],
        elevation_max: 4015,
        height_diff_up: 1500,
        ski_rating: '3.1',
        labande_ski_rating: 'S3',
        ski_exposition: 'E1',
        areas: [area(13, 'range', 'Mont-Blanc'), area(10, 'country', 'France'), area(14, 'range', 'Valais W')],
      },
    ];
    const wrapper = mount(InputDocument, {
      props: { documentType: 'waypoint' },
      global: {
        ...global,
        stubs: {
          ...global.stubs,
          IconWaypointType: true,
          IconArea: true,
          IconRatings: true,
          IconHeightDiffUp: true,
          Activities: true,
        },
      },
      attachTo: document.body,
    });
    vi.useFakeTimers();
    vi.spyOn(c2c, 'search').mockReturnValue(
      new ApiData(Promise.resolve({ data: { waypoints: { documents: waypoints } } } as never))
    );
    await wrapper.find('input').setValue('Côte Belle');
    await vi.advanceTimersByTimeAsync(300);
    await flushPromises();

    const options = wrapper.findAll('.dropdown-item-option');
    expect(options[0].text()).toContain('Belledonne');
    expect(options[0].text()).not.toContain('Isère');
    expect(options[0].text()).not.toContain('France');
    expect(options[1].text()).toContain('Isère');
    expect(options[1].text()).not.toContain('France');
    expect(options[2].text()).toContain('France');
    expect(options[3].find('.option-details').exists()).toBe(false);
    // a route shows its difficulty, not its highest point
    expect(options[4].find('.option-rating').text()).toBe('3.1 / S3');
    expect(options[4].text()).toContain('1500');
    expect(options[4].text()).not.toContain('4015');
    expect(options[4].text()).not.toContain('E1');
    // a route across several ranges shows them all
    expect(options[4].find('.option-area').text()).toBe('Mont-Blanc, Valais W');
    expect(options[4].find('.option-area').attributes('title')).toBe('Mont-Blanc, Valais W');
  });

  it('closes on a click outside, and can be focused by its parent', async () => {
    const wrapper = mountInput({});
    await search(wrapper);

    document.body.click();
    await nextTick();
    expect(wrapper.find('.dropdown-menu').exists()).toBe(false);

    (wrapper.vm as unknown as { focus(): void }).focus();
    expect(document.activeElement).toBe(wrapper.find('input').element);
  });

  describe('suggestions', () => {
    const anna = { document_id: 11, type: 'u', name: 'Anna Alpine', forum_username: 'anna' };
    const bruno = { document_id: 12, type: 'u', name: 'Bruno Bloc', forum_username: 'bb' };
    const chloe = { document_id: 13, type: 'u', name: 'Chloé Roux', forum_username: 'chloe' };
    const annabelle = { document_id: 14, type: 'u', name: 'Annabelle', forum_username: 'annab' };

    const mountUsers = (props: Record<string, unknown> = {}) => {
      const loadSuggestions = vi.fn().mockResolvedValue([anna, bruno, chloe]);
      const wrapper = mount(InputDocument, {
        props: { documentType: 'profile', multiple: true, modelValue: [], loadSuggestions, ...props },
        global,
        attachTo: document.body,
      });
      return { wrapper, loadSuggestions };
    };
    // the listed users, by forum name
    const listed = (wrapper: ReturnType<typeof mountUsers>['wrapper']) =>
      wrapper.findAll('.dropdown-item-option').map((item) => item.find('.is-italic').text());
    const type = async (wrapper: ReturnType<typeof mountUsers>['wrapper'], text: string, found: object[] = []) => {
      vi.spyOn(c2c, 'search').mockReturnValue(
        new ApiData(Promise.resolve({ data: { users: { documents: found } } } as never))
      );
      await wrapper.find('input').setValue(text);
      await vi.advanceTimersByTimeAsync(300);
      await flushPromises();
    };

    it('lists the suggestions on focus, loaded once', async () => {
      vi.useFakeTimers();
      const { wrapper, loadSuggestions } = mountUsers({ modelValue: [bruno] });

      await wrapper.find('input').trigger('focus');
      await flushPromises();

      expect(listed(wrapper)).toEqual(['@anna', '@bb', '@chloe']);
      // the participants already there keep their check mark, as in the search results
      expect(wrapper.findAll('.dropdown-item-option')[1]!.find('.has-text-success').exists()).toBe(true);
      expect(wrapper.text()).not.toContain('No result found');

      document.body.click();
      await nextTick();
      expect(wrapper.find('.dropdown-menu').exists()).toBe(false);

      await wrapper.find('input').trigger('focus');
      await flushPromises();
      expect(listed(wrapper)).toEqual(['@anna', '@bb', '@chloe']);
      expect(loadSuggestions).toHaveBeenCalledTimes(1);
    });

    it('shows a user on one line, name · forum name, without the icon of the only type searched', async () => {
      vi.useFakeTimers();
      const { wrapper } = mountUsers();
      await wrapper.find('input').trigger('focus');
      await flushPromises();

      const item = wrapper.findAll('.dropdown-item-option')[0]!;
      expect(item.classes()).toContain('is-mobile');
      expect(item.find('br').exists()).toBe(false);
      expect(item.find('.column:not(.is-narrow)').text()).toBe('· @anna');
      expect(item.find('.column.is-narrow').text()).toBe('');
    });

    it('filters the suggestions on the name or the forum name, without accents nor case', async () => {
      vi.useFakeTimers();
      const { wrapper } = mountUsers();
      await wrapper.find('input').trigger('focus');
      await flushPromises();

      await type(wrapper, 'CHLOE');
      expect(listed(wrapper)).toEqual(['@chloe']);

      await type(wrapper, 'bb');
      expect(listed(wrapper)).toEqual(['@bb']);
    });

    it('appends the search results that are not suggestions', async () => {
      vi.useFakeTimers();
      const { wrapper } = mountUsers();
      await wrapper.find('input').trigger('focus');
      await flushPromises();

      await type(wrapper, 'ann', [annabelle, anna]);

      expect(listed(wrapper)).toEqual(['@anna', '@annab']);
      // one list, without headers
      expect(wrapper.find('.has-text-weight-bold').exists()).toBe(false);
    });

    it('adds a suggestion on click', async () => {
      vi.useFakeTimers();
      const { wrapper } = mountUsers();
      await wrapper.find('input').trigger('focus');
      await flushPromises();

      await wrapper.findAll('.dropdown-item-option')[2]!.trigger('mousedown');

      expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual([[chloe]]);
      expect(wrapper.emitted('add')).toEqual([[chloe]]);
    });

    it('still searches when the suggestions cannot be loaded', async () => {
      vi.useFakeTimers();
      const { wrapper } = mountUsers({ loadSuggestions: vi.fn().mockRejectedValue(new Error('offline')) });
      await wrapper.find('input').trigger('focus');
      await flushPromises();
      expect(wrapper.find('.dropdown-menu').exists()).toBe(false);

      await type(wrapper, 'ann', [annabelle]);
      expect(listed(wrapper)).toEqual(['@annab']);
    });

    it('loads the suggestions again on the next focus after a failure', async () => {
      vi.useFakeTimers();
      const loadSuggestions = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue([anna]);
      const { wrapper } = mountUsers({ loadSuggestions });
      await wrapper.find('input').trigger('focus');
      await flushPromises();

      document.body.click();
      await wrapper.find('input').trigger('focus');
      await flushPromises();

      expect(loadSuggestions).toHaveBeenCalledTimes(2);
      expect(listed(wrapper)).toEqual(['@anna']);
    });

    it('picks a result with the keyboard: Down from the input, Down between the results, Enter', async () => {
      vi.useFakeTimers();
      const hut = { document_id: 104115, type: 'w', locales: [{ title: 'Refuge des Écrins' }] };
      const pass = { document_id: 38093, type: 'w', locales: [{ title: 'Col des Écrins' }] };
      const wrapper = mount(InputDocument, {
        props: {
          documentType: 'waypoint',
          modelValue: undefined,
          loadSuggestions: vi.fn().mockResolvedValue([hut, pass]),
        },
        global,
        attachTo: document.body,
      });
      await wrapper.find('input').trigger('focus');
      await flushPromises();

      await wrapper.find('input').trigger('keydown', { key: 'ArrowDown' });
      const options = wrapper.findAll('.dropdown-item-result');
      expect(options[0]!.attributes('tabindex')).toBe('0');
      expect(options[0]!.attributes('role')).toBe('option');
      expect(document.activeElement).toBe(options[0]!.element);
      await options[0]!.trigger('keydown', { key: 'ArrowDown' });
      expect(document.activeElement).toBe(options[1]!.element);

      await options[1]!.trigger('keydown', { key: 'Enter' });
      expect(wrapper.emitted('add')).toEqual([[pass]]);
      // the results closed, the focus back in the input, without opening them again
      await flushPromises();
      expect(document.activeElement).toBe(wrapper.find('input').element);
      expect(wrapper.find('.dropdown-item-result').exists()).toBe(false);
      // Enter still held repeats in the input: ignored until released
      const input = wrapper.find('input').element;
      const keydown = (repeat: boolean) => {
        const event = new KeyboardEvent('keydown', { key: 'Enter', repeat, cancelable: true });
        input.dispatchEvent(event);
        return event.defaultPrevented;
      };
      expect(keydown(true)).toBe(true);
      input.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter' }));
      expect(keydown(true)).toBe(false);

      // released elsewhere: a new press there ends the suppression
      const options2 = async () => {
        await wrapper.find('input').trigger('focus');
        await flushPromises();
        await wrapper.find('input').trigger('keydown', { key: 'ArrowDown' });
        await wrapper.findAll('.dropdown-item-result')[0]!.trigger('keydown', { key: 'Enter' });
        await flushPromises();
      };
      await options2();
      expect(keydown(true)).toBe(true);
      expect(keydown(false)).toBe(false);
      expect(keydown(true)).toBe(false);
      wrapper.unmount();
    });

    it('starts from the text given, and filters documents suggested on their title under their header', async () => {
      vi.useFakeTimers();
      const hut = { document_id: 104115, type: 'w', locales: [{ title: 'Refuge des Écrins' }] };
      const pass = { document_id: 38093, type: 'w', locales: [{ title: 'Col des Écrins' }] };
      vi.spyOn(c2c, 'search').mockReturnValue(
        new ApiData(Promise.resolve({ data: { waypoints: { documents: [] } } } as never))
      );
      const wrapper = mount(InputDocument, {
        props: {
          documentType: 'waypoint',
          modelValue: undefined,
          initialText: 'refuge ecrins',
          loadSuggestions: vi.fn().mockResolvedValue([hut, pass]),
          suggestionsHeader: 'Associated with this document',
        },
        global,
        attachTo: document.body,
      });
      expect((wrapper.find('input').element as HTMLInputElement).value).toBe('refuge ecrins');

      await wrapper.find('input').trigger('focus');
      await vi.advanceTimersByTimeAsync(300);
      await flushPromises();
      expect(c2c.search).toHaveBeenCalledWith(expect.objectContaining({ q: 'refuge ecrins' }));
      expect(wrapper.find('.dropdown-item.has-text-weight-bold').text()).toBe('Associated with this document');
      expect(wrapper.findAll('.dropdown-item-option')).toHaveLength(1);
      wrapper.unmount();
    });
  });

  describe('full screen search on a phone held upright', () => {
    beforeEach(() => stubShell(true));

    const searchIn = async (wrapper: ReturnType<typeof mountInput>) => {
      await wrapper.find('input').trigger('focus');
      await search(wrapper);
    };

    it('fills the screen while searching, and the back button closes it', async () => {
      const wrapper = mountInput({});
      await searchIn(wrapper);

      expect(wrapper.find('.is-sheet').exists()).toBe(true);
      expect(document.body.style.overflow).toBe('hidden');

      await wrapper.find('.sheet-back').trigger('click');
      expect(wrapper.find('.is-sheet').exists()).toBe(false);
      expect(wrapper.find('.dropdown-menu').exists()).toBe(false);
      expect(document.body.style.overflow).toBe('');
      expect((wrapper.find('input').element as HTMLInputElement).value).toBe('');
    });

    it('empties the input when closed during a word the keyboard is still composing', async () => {
      const wrapper = mountInput({});
      await searchIn(wrapper);
      const input = wrapper.find('input');
      await input.trigger('compositionstart');
      // a phone keyboard ends the composition on the blur, and v-model then reads the input
      input.element.addEventListener('blur', () => input.element.dispatchEvent(new Event('compositionend')));

      await wrapper.find('.sheet-back').trigger('click');
      expect((input.element as HTMLInputElement).value).toBe('');
      expect(wrapper.find('.is-sheet').exists()).toBe(false);
    });

    it('stays in place for an input whose results are listed by its parent', async () => {
      const wrapper = mountInput({ showOptions: false });
      await searchIn(wrapper);

      expect(wrapper.find('.is-sheet').exists()).toBe(false);
      expect(wrapper.emitted('load-options')).toHaveLength(1);
    });

    it('closes when one document is picked', async () => {
      const wrapper = mountInput({});
      await searchIn(wrapper);

      await wrapper.findAll('.dropdown-item-option')[1].trigger('mousedown');
      expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual([routes[1]]);
      expect(wrapper.find('.is-sheet').exists()).toBe(false);
    });

    it('stays open with its results to pick several documents', async () => {
      const wrapper = mountInput({ multiple: true, modelValue: [], clearInputOnToggle: true });
      await searchIn(wrapper);

      await wrapper.findAll('.dropdown-item-option')[0].trigger('mousedown');
      await wrapper.setProps({ modelValue: [routes[0]] });
      expect(wrapper.find('.is-sheet').exists()).toBe(true);
      expect(wrapper.findAll('.dropdown-item-option')).toHaveLength(2);
      expect(wrapper.findAll('.dropdown-item-option')[0].find('.has-text-success').exists()).toBe(true);
      expect((wrapper.find('input').element as HTMLInputElement).value).toBe('Arête');
    });

    describe('the back button of the phone', () => {
      // one router for all the tests: a router listens to the history for good, and resets itself when the last app
      // using it is unmounted: an app keeps it
      const router = createRouter({
        history: createWebHistory(),
        routes: [{ path: '/:path(.*)*', component: { template: '<div />' } }],
      });
      createApp({ render: () => null })
        .use(router)
        .mount(document.createElement('div'));
      // the popstate of history.back() comes in a task of its own
      const popstate = () => new Promise((resolve) => window.addEventListener('popstate', resolve, { once: true }));

      const mountWithRouter = async (props: Record<string, unknown>) => {
        await router.push(`/routes/edit/${Math.random()}`);
        return mount(InputDocument, {
          props: { documentType: 'route', ...props },
          global: { ...global, plugins: [router], stubs: { ...global.stubs, Activities: true } },
          attachTo: document.body,
        });
      };

      it('closes the search and stays on the page', async () => {
        const wrapper = await mountWithRouter({});
        const page = router.currentRoute.value.fullPath;
        const historyLength = history.length;
        await searchIn(wrapper);
        // jsdom sends popstate from a timer
        vi.useRealTimers();
        expect(history.state.c2cSearchSheet).toBe(true);
        expect(router.listening).toBe(false);

        const back = popstate();
        history.back();
        await back;
        await nextTick();

        expect(wrapper.find('.is-sheet').exists()).toBe(false);
        expect(history.state.c2cSearchSheet).toBeUndefined();
        expect(router.currentRoute.value.fullPath).toBe(page);
        expect(router.listening).toBe(true);
        expect(history.length).toBe(historyLength + 1);
        wrapper.unmount();
      });

      it('leaves the history entry of the search when it is closed by its own back button', async () => {
        const wrapper = await mountWithRouter({});
        await searchIn(wrapper);
        vi.useRealTimers();

        const back = popstate();
        await wrapper.find('.sheet-back').trigger('click');
        await back;

        expect(history.state.c2cSearchSheet).toBeUndefined();
        expect(router.listening).toBe(true);
        wrapper.unmount();
      });

      // a filter in the address: going back to leave the search must not undo it
      it.each([
        ['the search stays', false],
        ['its input goes away', true],
      ])('keeps the address changed by the document picked, when %s', async (_, replaced) => {
        const path = `/moderation/${Math.random()}`;
        await router.push(path);
        const Page = defineComponent({
          components: { InputDocument },
          data: () => ({ picked: false }),
          methods: {
            pick() {
              this.picked = replaced;
              void router.replace({ query: { area: '2' } });
            },
          },
          template: '<div><input-document v-if="!picked" document-type="route" @update:model-value="pick" /></div>',
        });
        const page = mount(Page, {
          global: { ...global, plugins: [router], stubs: { ...global.stubs, Activities: true } },
          attachTo: document.body,
        });
        await searchIn(page as never);
        vi.useRealTimers();
        // Vue drops an event older than its listener, added at the time of the fake clock, which is ahead
        await new Promise((resolve) => setTimeout(resolve, 400));

        const back = popstate();
        await page.findAll('.dropdown-item-option')[1].trigger('mousedown');
        await back;
        await new Promise((resolve) => setTimeout(resolve, 20));

        expect(router.currentRoute.value.fullPath).toBe(path + '?area=2');
        expect(location.search).toBe('?area=2');
        expect(router.listening).toBe(true);
        page.unmount();
      });
    });

    it('stays in place for an input already at the top of the screen', async () => {
      const wrapper = mountInput({ sheetOnPhone: false });
      await searchIn(wrapper);

      expect(wrapper.find('.is-sheet').exists()).toBe(false);
      expect(wrapper.find('.dropdown-menu').exists()).toBe(true);
    });
  });
});

describe('InputAddress', () => {
  it('formats the chosen proposition, and emits it', async () => {
    vi.useFakeTimers();
    vi.spyOn(photon, 'getPropositions').mockResolvedValue({
      data: {
        features: [
          {
            geometry: { coordinates: [6.86, 45.92] },
            properties: { name: 'Gare', street: 'Avenue Michel Croz', city: 'Chamonix', country: 'France' },
          },
        ],
      },
    } as never);
    const wrapper = mount(InputAddress, { props: { defaultAddress: 'x' }, global });

    await wrapper.find('input').setValue('Gare de Cham');
    await vi.advanceTimersByTimeAsync(600);
    await flushPromises();
    await wrapper.find('li').trigger('mousedown');

    const expected = 'Gare Avenue Michel Croz, Chamonix, France';
    expect((wrapper.find('input').element as HTMLInputElement).value).toBe(expected);
    expect(wrapper.emitted('update:props')![0][0]).toMatchObject({ address: expected });
  });

  it('shows the coordinates of a place without address', async () => {
    const wrapper = mount(InputAddress, {
      props: { defaultAddress: { geometry: { coordinates: [6.86543, 45.92345] }, properties: {} } },
      global,
    });

    expect((wrapper.find('input').element as HTMLInputElement).value).toBe('6.8654, 45.9235');
  });
});

describe('InputMarkdown', () => {
  it('passes its value to the editor, and emits the edited one', async () => {
    const MarkdownEditor = { name: 'MarkdownEditor', props: ['modelValue'], template: '<textarea />' };
    const wrapper = mount(InputMarkdown, {
      props: { modelValue: 'Hello' },
      global: { stubs: { MarkdownEditor } },
    });
    const editor = wrapper.findComponent(MarkdownEditor);

    expect(editor.props('modelValue')).toBe('Hello');
    editor.vm.$emit('update:modelValue', 'Hello world');
    expect(wrapper.emitted('update:modelValue')).toEqual([['Hello world']]);
  });
});
