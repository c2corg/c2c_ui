import { mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import CoordinateInput from './CoordinateInput.vue';

import { useSyncedPreferencesStore } from '@/stores/synced-preferences';

const GRENOBLE: [number, number] = [5.678611, 45.182778];
const ZERMATT: [number, number] = [7.749117, 46.020713];

const mountInput = (modelValue: [number, number] | null, lang = 'fr') =>
  mount(CoordinateInput, {
    props: { modelValue },
    attachTo: document.body,
    global: {
      config: {
        globalProperties: { $gettext: (text: string) => text, $language: { current: lang } } as never,
      },
    },
  });
type Wrapper = ReturnType<typeof mountInput>;

const formatButtons = (wrapper: Wrapper) => wrapper.findAll('.buttons button').map((button) => button.text());
const choose = (wrapper: Wrapper, label: string) =>
  wrapper
    .findAll('.buttons button')
    .find((button) => button.text() === label)!
    .trigger('click');
const box = (wrapper: Wrapper, name: string) => wrapper.find(`[id$="-${name}"]`);
const boxValues = (wrapper: Wrapper) =>
  Object.fromEntries(
    wrapper
      .findAll('input, select')
      .map((element) => [
        element.attributes('id')!.replace(/^.*?-(?=[a-z]+(-[a-z]+)?$)/, ''),
        (element.element as HTMLInputElement).value,
      ])
  );
const type = async (wrapper: Wrapper, name: string, value: string) => {
  await box(wrapper, name).setValue(value);
  await box(wrapper, name).trigger('input');
};
// the focus leaves the coordinates
const leave = (wrapper: Wrapper) => wrapper.find('.coordinate-input').trigger('focusout', { relatedTarget: null });
const emitted = (wrapper: Wrapper) => wrapper.emitted('update:modelValue') as [[number, number]][] | undefined;

describe('CoordinateInput', () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('shows decimal degrees with the decimal separator of the language, by default', () => {
    expect(boxValues(mountInput(GRENOBLE))).toEqual({ lon: '5,678611', lat: '45,182778' });
    expect(boxValues(mountInput(GRENOBLE, 'en'))).toEqual({ lon: '5.678611', lat: '45.182778' });
  });

  it('offers LV95 in Switzerland only', () => {
    expect(formatButtons(mountInput(GRENOBLE))).toEqual(['Decimal degrees', `D° M' S"`, `D° M.m'`, 'UTM']);
    expect(formatButtons(mountInput(ZERMATT))).toContain('LV95');
  });

  it('keeps the format chosen for the next points, on all the devices, LV95 in Switzerland only', async () => {
    await choose(mountInput(ZERMATT), 'LV95');
    expect(useSyncedPreferencesStore().get('coordinates.format')).toBe('lv95');

    expect(boxValues(mountInput(ZERMATT))).toEqual({ east: '2624044', north: '1096621' });
    expect(boxValues(mountInput(GRENOBLE))).toEqual({ lon: '5,678611', lat: '45,182778' });
  });

  it('shows an angle in one box per part, the hemisphere in a list', async () => {
    const wrapper = mountInput([-70.010864, -32.653179]);
    await choose(wrapper, `D° M' S"`);
    expect(boxValues(wrapper)).toEqual({
      'lon-degrees': '70',
      'lon-minutes': '0',
      'lon-seconds': '39,1',
      'lon-hemisphere': 'W',
      'lat-degrees': '32',
      'lat-minutes': '39',
      'lat-seconds': '11,4',
      'lat-hemisphere': 'S',
    });
    expect(wrapper.findAll('option').map((option) => option.text())).toEqual(['E', 'W', 'N', 'S']);
  });

  it('moves the point when the focus leaves the coordinates', async () => {
    const wrapper = mountInput(GRENOBLE);
    await choose(wrapper, `D° M.m'`);
    await type(wrapper, 'lat-minutes', '30');
    expect(emitted(wrapper)).toBeUndefined();
    await leave(wrapper);
    const [[[lon, lat]]] = emitted(wrapper)!;
    expect(lon).toBeCloseTo(5.678611, 4);
    expect(lat).toBeCloseTo(45.5, 9);
  });

  it('does not move the point from one box to the next', async () => {
    const wrapper = mountInput(GRENOBLE);
    await choose(wrapper, `D° M' S"`);
    await type(wrapper, 'lat-minutes', '');
    await wrapper.find('.coordinate-input').trigger('focusout', { relatedTarget: box(wrapper, 'lat-seconds').element });
    expect(emitted(wrapper)).toBeUndefined();
    expect((box(wrapper, 'lat-minutes').element as HTMLInputElement).value).toBe('');
    await type(wrapper, 'lat-minutes', '61');
    await wrapper.find('.coordinate-input').trigger('focusout', { relatedTarget: box(wrapper, 'lat-seconds').element });
    expect(box(wrapper, 'lat-minutes').classes()).toContain('is-danger');
  });

  it('drops what was typed when the format is chosen in another tab', async () => {
    const wrapper = mountInput(GRENOBLE);
    await type(wrapper, 'lat', '95');
    await leave(wrapper);
    expect(wrapper.find('.coordinate-error').exists()).toBe(true);
    useSyncedPreferencesStore().set('coordinates.format', 'dms');
    await wrapper.vm.$nextTick();
    expect(wrapper.find('.coordinate-error').exists()).toBe(false);
    expect(boxValues(wrapper)['lat-degrees']).toBe('45');
  });

  it('moves the point to the other hemisphere at once', async () => {
    const wrapper = mountInput(GRENOBLE);
    await choose(wrapper, `D° M' S"`);
    await box(wrapper, 'lon-hemisphere').setValue('W');
    expect(emitted(wrapper)![0][0][0]).toBeCloseTo(-5.678611, 4);
  });

  it('reads a whole angle pasted in one box', async () => {
    const wrapper = mountInput(GRENOBLE);
    await choose(wrapper, `D° M' S"`);
    const clipboardData = { getData: () => `46°01'14.6"N` };
    await box(wrapper, 'lat-minutes').trigger('paste', { clipboardData });
    expect(emitted(wrapper)![0][0][1]).toBeCloseTo(46 + 1 / 60 + 14.6 / 3600, 9);
  });

  it('says what is wrong and in which boxes, without moving the point', async () => {
    const wrapper = mountInput(GRENOBLE);
    await choose(wrapper, 'UTM');
    expect(boxValues(wrapper)).toEqual({ zone: '31T', easting: '710443', northing: '5006746' });
    await type(wrapper, 'zone', '31U');
    await leave(wrapper);

    expect(emitted(wrapper)).toBeUndefined();
    expect(wrapper.find('.coordinate-error').text()).toBe(
      'The band letter of the zone does not match the northing: check one or the other'
    );
    expect(box(wrapper, 'zone').classes()).toContain('is-danger');
    expect(box(wrapper, 'northing').classes()).toContain('is-danger');
    expect(box(wrapper, 'easting').classes()).not.toContain('is-danger');
  });

  it('waits for the boxes not reached yet when a new point is typed, until the focus leaves', async () => {
    const wrapper = mountInput(null);
    await type(wrapper, 'lon', '6,5');
    await wrapper.find('.coordinate-input').trigger('focusout', { relatedTarget: box(wrapper, 'lat').element });
    expect(wrapper.find('.coordinate-error').exists()).toBe(false);

    await leave(wrapper);
    expect(wrapper.find('.coordinate-error').text()).toBe('Latitude: a number from -90 to 90');

    await type(wrapper, 'lat', '45');
    await leave(wrapper);
    expect(emitted(wrapper)).toEqual([[[6.5, 45]]]);
  });

  it('drops what was typed when the point moves on the map', async () => {
    const wrapper = mountInput(GRENOBLE);
    await type(wrapper, 'lat', '91');
    await leave(wrapper);
    expect(wrapper.find('.coordinate-error').exists()).toBe(true);

    await wrapper.setProps({ modelValue: ZERMATT });
    expect(wrapper.find('.coordinate-error').exists()).toBe(false);
    expect(boxValues(wrapper)).toEqual({ lon: '7,749117', lat: '46,020713' });
  });
});
