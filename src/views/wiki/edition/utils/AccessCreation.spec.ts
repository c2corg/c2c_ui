import { flushPromises, mount, shallowMount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import AccessCreation from './AccessCreation.vue';

import { ApiData } from '@/js/apis/BaseApi';
import constants from '@/js/constants';
import type Field from '@/js/constants/Field';
import { fakeGettext } from '@/js/gettext-test-utils';
import documentUtils, { type C2cDocument } from '@/js/vue-plugins/document-utils';
import genericComponents from '@/js/vue-plugins/generic-components';

const api = vi.hoisted(() => ({ create: vi.fn(), sampleTerrain: vi.fn(), toast: vi.fn() }));
vi.mock('@/js/apis/c2c', () => ({ default: { waypoint: { create: api.create } } }));
vi.mock('@/components/map/map-3d-terrain', () => ({ sampleTerrain: api.sampleTerrain }));
vi.mock('@/js/toast', () => ({ toast: api.toast }));

const geom = '{"type":"Point","coordinates":[635956,5723604]}';
const track = '{"type":"LineString","coordinates":[[635956,5723604],[636500,5724500]]}';

const open = async (geom_detail: string | null = null, { realFields = false } = {}) => {
  const reached = { type: 'r', locales: [{ lang: 'it' }], geometry: { geom, geom_detail } } as unknown as C2cDocument;
  const wrapper = (realFields ? mount : shallowMount)(AccessCreation, {
    props: { reached },
    global: {
      // the inputs, registered globally as in the app
      plugins: realFields ? [documentUtils, genericComponents] : [documentUtils],
      stubs: {
        MapInputRow: { name: 'MapInputRow', props: ['document', 'documents'], template: '<div />' },
        FaIcon: true,
      },
      config: {
        globalProperties: { $gettext: fakeGettext, $filters: { uppercaseFirstLetter: (s: string) => s } } as never,
      },
    },
  });
  await flushPromises();
  // the document its map and its fields edit
  const document = wrapper.findComponent({ name: 'MapInputRow' }).props('document') as C2cDocument;
  const field = (name: string) =>
    wrapper
      .findAllComponents({ name: 'FormField' })
      .map((found) => found.props('field') as Field)
      .find((found) => found.name === name)!;
  const create = async () => {
    await wrapper.find('.create').trigger('click');
    await flushPromises();
  };
  return { wrapper, document, field, create };
};

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  api.create.mockReset();
  api.toast.mockReset();
  api.sampleTerrain.mockReset().mockResolvedValue([812.4]);
});

describe('AccessCreation', () => {
  it('starts where the track does, at the elevation of the terrain, and gives the access once created', async () => {
    api.create.mockReturnValue(new ApiData(Promise.resolve({ data: { document_id: 9 } } as never)));
    const { wrapper, document, create } = await open(track);
    expect(JSON.parse(document.geometry!.geom!).coordinates).toEqual([
      expect.closeTo(635956, 0),
      expect.closeTo(5723604, 0),
    ]);
    expect(document.elevation).toBe(812);

    document.locales![0].title = 'Parcheggio';
    await create();

    expect(api.create).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ type: 'w', waypoint_type: 'access', elevation: 812 })
    );
    expect(wrapper.emitted('created')).toEqual([
      [expect.objectContaining({ document_id: 9, waypoint_type: 'access' })],
    ]);
    expect((wrapper.emitted('created')![0][0] as C2cDocument).locales![0]).toMatchObject({
      lang: 'it',
      title: 'Parcheggio',
    });
  });

  it('gives the access as it was published, not as changed meanwhile', async () => {
    let answer!: (value: unknown) => void;
    api.create.mockReturnValue(new ApiData(new Promise((resolve) => (answer = resolve)) as never));
    const { wrapper, document, create } = await open(track);
    document.locales![0].title = 'Parcheggio';
    await create();
    expect(wrapper.emitted('update:saving')).toEqual([[true]]);

    document.locales![0].title = 'Altro';
    answer({ data: { document_id: 9 } });
    await flushPromises();

    expect((wrapper.emitted('created')![0][0] as C2cDocument).locales![0].title).toBe('Parcheggio');
    expect(wrapper.emitted('update:saving')).toEqual([[true], [false]]);
  });

  it('creates nothing while the document is being saved', async () => {
    api.create.mockReturnValue(new ApiData(Promise.resolve({ data: { document_id: 9 } } as never)));
    const { wrapper, document, create } = await open(track);
    document.locales![0].title = 'Parcheggio';
    await wrapper.setProps({ blocked: true });
    await create();
    expect(wrapper.find('.create').attributes('disabled')).toBeDefined();
    expect(api.create).not.toHaveBeenCalled();

    // refused by the API: the form goes on
    await wrapper.setProps({ blocked: false });
    await create();
    expect(api.create).toHaveBeenCalledOnce();
  });

  it('asks for the place, the name and the elevation, without marking the fields of the form around', async () => {
    const { wrapper, document, field, create } = await open();
    // the point of a route without track is not the one of its access
    expect(document.geometry!.geom).toBeNull();

    await create();

    expect(api.create).not.toHaveBeenCalled();
    expect(wrapper.find('[role=alert]').text()).toBe('required field');
    expect(field('title').error).not.toBeNull();
    expect(field('elevation').error).not.toBeNull();
    expect(constants.objectDefinitions.waypoint.fields.title.error ?? null).toBeNull();

    document.locales![0].title = 'Parcheggio';
    document.elevation = 0;
    await flushPromises();
    expect(field('title').error).toBeNull();
    await create();
    expect(field('elevation').error).toBeNull();
  });

  it('follows the point for the elevation, but keeps the one typed', async () => {
    const { document } = await open(track);
    api.sampleTerrain.mockResolvedValue([900]);
    document.geometry!.geom = '{"type":"Point","coordinates":[636000,5723700]}';
    await flushPromises();
    expect(document.elevation).toBe(900);

    // typed back to the one of the terrain: the user's own all the same
    document.elevation = 950;
    await flushPromises();
    document.elevation = 900;
    api.sampleTerrain.mockResolvedValue([0]);
    document.geometry!.geom = geom;
    await flushPromises();
    expect(document.elevation).toBe(900);

    // emptied: filled again, by the sea
    document.elevation = null;
    document.geometry!.geom = '{"type":"Point","coordinates":[636000,5723700]}';
    await flushPromises();
    expect(document.elevation).toBe(0);

    // emptied, then the same typed
    document.elevation = null;
    document.elevation = 0;
    api.sampleTerrain.mockResolvedValue([700]);
    document.geometry!.geom = geom;
    await flushPromises();
    expect(document.elevation).toBe(0);
  });

  it('keeps the elevation being typed when the terrain answers', async () => {
    let answer!: (heights: number[]) => void;
    api.sampleTerrain.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { wrapper, document } = await open(track, { realFields: true });
    // loaded with the first one shown
    await vi.waitFor(() => expect(wrapper.find('input[type=number]').exists()).toBe(true));
    const elevation = wrapper.find<HTMLInputElement>('input[type=number]');

    // the field gives its number once left
    elevation.element.value = '950';
    await elevation.trigger('input');
    answer([812]);
    await flushPromises();
    expect(elevation.element.value).toBe('950');
    expect(document.elevation).toBeNull();

    await elevation.trigger('change');
    expect(document.elevation).toBe(950);
    api.sampleTerrain.mockResolvedValue([700]);
    document.geometry!.geom = geom;
    await flushPromises();
    expect(document.elevation).toBe(950);
    expect(elevation.element.value).toBe('950');
  });

  it('leaves the elevation of the former place out when the terrain does not answer', async () => {
    const { document } = await open(track);
    api.sampleTerrain.mockRejectedValue(new Error('network'));
    document.geometry!.geom = '{"type":"Point","coordinates":[636000,5723700]}';
    await flushPromises();
    expect(document.elevation).toBeNull();
  });

  it('stays open with what was typed when the API refuses it', async () => {
    api.create.mockImplementation(() => new ApiData(Promise.reject({ code: 'ERR_NETWORK', message: 'Network Error' })));
    const { wrapper, document, create } = await open(track);
    document.locales![0].title = 'Parcheggio';
    await create();

    expect(api.toast).toHaveBeenCalledOnce();
    expect(wrapper.emitted('created')).toBeUndefined();
    expect(wrapper.find('.create').classes()).not.toContain('is-loading');
  });
});
