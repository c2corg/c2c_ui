import { flushPromises } from '@vue/test-utils';
import type { FeatureCollection } from 'geojson';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FakeMap, resetMocks, state } from './maplibre-mock';
import { EDITOR_LAYER_IDS, TrackEditor, type TrackEditorOptions } from './track-editor';

import type { EditGeometry } from '@/js/geo/track-edit/track-ops';

vi.mock('maplibre-gl', () => import('./maplibre-mock'));

// the fake map: a pixel is a thousandth of a degree (project, unproject), the pointer tolerance 10 pixels
const pixel = (lng: number, lat: number) => ({ x: lng * 1000, y: lat * 1000 });

let container: HTMLElement;
let map: FakeMap;
let editor: TrackEditor | null;

const create = (options: TrackEditorOptions = {}) => {
  map = new FakeMap({ style: { version: 8, sources: {}, layers: [] }, container });
  editor = new TrackEditor(map as unknown as MapLibreMap, { touch: false, ...options });
  return editor;
};

// a click on the map at a longitude, latitude
const click = (lng: number, lat: number, originalEvent: Record<string, unknown> = {}) =>
  map.fire('click', { point: pixel(lng, lat), lngLat: { lng, lat }, originalEvent });

const positions = (geometry: EditGeometry) => geometry.lines.map((line) => line.map(([lon, lat]) => [lon, lat]));
const features = (id: string) => (map.data[id] as FeatureCollection).features;

beforeEach(() => {
  resetMocks();
  container = document.createElement('div');
  document.body.append(container);
});
afterEach(() => {
  editor?.destroy();
  editor = null;
  container.remove();
});

describe('TrackEditor', () => {
  it('adds its layers and sources to the map', () => {
    create();

    expect(EDITOR_LAYER_IDS.every((id) => map.getLayer(id))).toBe(true);
    expect(Object.keys(map.style.sources)).toContain('edit-lines');
  });

  it('adds its lines under the layer given, its points on top', () => {
    map = new FakeMap({
      style: { version: 8, sources: {}, layers: [{ id: 'names', type: 'background' }] },
      container,
    });
    editor = new TrackEditor(map as unknown as MapLibreMap, { touch: false, linesBefore: 'names' });

    expect(map.getLayersOrder()).toEqual([
      'edit-areas',
      'edit-casing',
      'edit-lines',
      'edit-preview',
      'edit-selection',
      'names',
      'edit-vertices',
      'edit-point',
      'edit-hover',
    ]);
  });

  it('draws the geometry it is given', () => {
    const editor = create();

    editor.setGeometry({
      point: null,
      lines: [
        [
          [6.8, 45.9, 1000, NaN],
          [6.9, 45.9, 1000, NaN],
        ],
      ],
    });

    expect(features('edit-lines').length).toBeGreaterThan(0);
    expect(editor.state).toMatchObject({ empty: false, lines: 1, canUndo: false, drawing: false });
  });

  it('draws at first, when there is nothing yet', () => {
    const editor = create();

    editor.setGeometry({ point: null, lines: [] });

    expect(editor.state).toMatchObject({ empty: true, drawing: true });
  });

  it('adds a position at each click while drawing, and tells of the change', () => {
    const onChange = vi.fn();
    const editor = create({ onChange });
    editor.setGeometry({ point: null, lines: [] });

    click(6.8, 45.9);
    click(6.9, 45.95);

    expect(positions(editor.getGeometry())).toEqual([
      [
        [6.8, 45.9],
        [6.9, 45.95],
      ],
    ]);
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onChange).toHaveBeenLastCalledWith(editor.getGeometry());
    expect(editor.state.canUndo).toBe(true);
  });

  it('does not draw when its lines are not editable', () => {
    const editor = create({ linesEditable: false });
    editor.setGeometry({ point: null, lines: [] });

    click(6.8, 45.9);

    expect(editor.getGeometry().lines).toEqual([]);
    expect(editor.state.drawing).toBe(false);
  });

  it('places the point of the document at the first click, when it has none', () => {
    const onChange = vi.fn();
    const editor = create({ pointEditable: true, linesEditable: false, onChange });
    editor.setGeometry({ point: null, lines: [] });

    click(6.8, 45.9);

    expect(editor.getGeometry().point).toEqual([6.8, 45.9]);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('selects a position by a click on it, and deselects by a click on it again', () => {
    const editor = create();
    editor.setGeometry({
      point: null,
      lines: [
        [
          [6.8, 45.9, NaN, NaN],
          [6.9, 45.9, NaN, NaN],
        ],
      ],
    });

    click(6.9, 45.9);
    expect(editor.state.selection).toBe('vertex');

    click(6.9, 45.9);
    expect(editor.state.selection).toBeNull();
  });

  it('deletes a position by a Shift click', () => {
    const editor = create();
    editor.setGeometry({
      point: null,
      lines: [
        [
          [6.8, 45.9, NaN, NaN],
          [6.9, 45.9, NaN, NaN],
          [7, 45.9, NaN, NaN],
        ],
      ],
    });

    click(6.9, 45.9, { shiftKey: true });

    expect(positions(editor.getGeometry())).toEqual([
      [
        [6.8, 45.9],
        [7, 45.9],
      ],
    ]);
  });

  it('deletes the point by a Shift click on it, only when it can be edited', () => {
    const editor = create({ pointEditable: true });
    editor.setGeometry({ point: [6.8, 45.9], lines: [[]] });

    click(6.8, 45.9, { ctrlKey: true });

    expect(editor.getGeometry().point).toBeNull();
  });

  it('places and moves the required point (the georef of an outing), never deletes it', () => {
    const editor = create({ pointEditable: true, pointRequired: true, linesEditable: false });
    editor.setGeometry({ point: [6.8, 45.9], lines: [[]] });

    click(6.8, 45.9, { ctrlKey: true });
    expect(editor.getGeometry().point).toEqual([6.8, 45.9]);

    editor.clear();
    expect(editor.getGeometry().point).toEqual([6.8, 45.9]);

    editor.setGeometry({ point: null, lines: [[]] });
    click(6.8, 45.9);
    expect(editor.getGeometry().point).toEqual([6.8, 45.9]);
  });

  it('gives the required point the middle of the track drawn, and takes it along until it is moved', () => {
    const editor = create({ pointEditable: true, pointRequired: true });
    editor.setGeometry({ point: null, lines: [] });

    click(6.8, 45.9);
    expect(editor.getGeometry().point).toBeNull();
    click(7, 45.9);
    expect(editor.getGeometry().point?.[0]).toBeCloseTo(6.9, 6);
    click(7.2, 45.9);
    // the middle of the longer track
    expect(editor.getGeometry().point?.[0]).toBeCloseTo(7, 6);

    // moved by hand (here by the page): it stays where it was put
    editor.setGeometry({ ...editor.getGeometry(), point: [6.5, 46] }, { undoable: true });
    click(7.4, 45.9);
    expect(editor.getGeometry().point).toEqual([6.5, 46]);
  });

  it('places the required point by a click once the drawing is over', () => {
    const editor = create({ pointEditable: true, pointRequired: true });
    editor.setGeometry({ point: null, lines: [] });
    editor.setDrawing(false);

    click(6.8, 45.9);

    expect(editor.getGeometry().point).toEqual([6.8, 45.9]);
    expect(editor.getGeometry().lines.flat()).toHaveLength(0);
  });

  it('stops drawing when the page gives it a track (a GPS file)', () => {
    const editor = create();
    editor.setGeometry({ point: null, lines: [] });
    expect(editor.state.drawing).toBe(true);

    editor.setGeometry(
      {
        point: null,
        lines: [
          [
            [6.8, 45.9, NaN, NaN],
            [6.9, 45.9, NaN, NaN],
          ],
        ],
      },
      { undoable: true }
    );

    expect(editor.state.drawing).toBe(false);
  });

  it('goes on drawing when the page changes the point of a document that has a track', () => {
    const editor = create();
    const line = [
      [6.8, 45.9, NaN, NaN],
      [6.9, 45.9, NaN, NaN],
    ];
    editor.setGeometry({ point: null, lines: [line] });
    editor.setDrawing(true);

    editor.setGeometry({ point: [6.85, 45.9], lines: [line.map((p) => [...p])] }, { undoable: true });

    expect(editor.state.drawing).toBe(true);
  });

  it('deletes the selection with Delete', () => {
    const editor = create();
    editor.setGeometry({
      point: null,
      lines: [
        [
          [6.8, 45.9, NaN, NaN],
          [6.9, 45.9, NaN, NaN],
          [7, 45.9, NaN, NaN],
        ],
      ],
    });
    click(6.9, 45.9);
    // the keys act after a click in the map
    container.dispatchEvent(new Event('pointerdown', { bubbles: true }));

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));

    expect(editor.getGeometry().lines[0]).toHaveLength(2);
  });

  it('undoes and redoes', () => {
    const editor = create();
    editor.setGeometry({ point: null, lines: [] });
    click(6.8, 45.9);
    click(6.9, 45.9);

    editor.undo();
    expect(editor.getGeometry().lines[0]).toHaveLength(1);
    expect(editor.state).toMatchObject({ canUndo: true, canRedo: true });

    editor.redo();
    expect(editor.getGeometry().lines[0]).toHaveLength(2);
    expect(editor.state.canRedo).toBe(false);
  });

  it('undoes and redoes with the keyboard', () => {
    const editor = create();
    editor.setGeometry({ point: null, lines: [] });
    click(6.8, 45.9);
    // the keys act after a click in the map
    container.dispatchEvent(new Event('pointerdown', { bubbles: true }));

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
    expect(editor.getGeometry().lines.flat()).toHaveLength(0);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, shiftKey: true, bubbles: true }));
    expect(editor.getGeometry().lines.flat()).toHaveLength(1);
  });

  it('keeps the history of an undoable new geometry, and forgets it otherwise', () => {
    const editor = create();
    editor.setGeometry({ point: null, lines: [] });
    click(6.8, 45.9);

    editor.setGeometry({ point: [1, 1], lines: [] }, { undoable: true });
    expect(editor.state.canUndo).toBe(true);
    editor.undo();
    expect(editor.getGeometry().lines.flat()).toHaveLength(1);

    editor.setGeometry({ point: null, lines: [] });
    expect(editor.state.canUndo).toBe(false);
  });

  it('splits, merges, densifies and simplifies', () => {
    const editor = create();
    editor.setGeometry({
      point: null,
      lines: [
        [
          [6.8, 45.9, NaN, NaN],
          [6.85, 45.9, NaN, NaN],
          [6.9, 45.9, NaN, NaN],
        ],
      ],
    });
    click(6.85, 45.9);
    expect(editor.state.canSplit).toBe(true);

    editor.splitSelection();
    expect(editor.getGeometry().lines).toHaveLength(2);
    expect(editor.state.canMerge).toBe(true);

    editor.mergeLines();
    expect(editor.getGeometry().lines).toHaveLength(1);
    expect(editor.getGeometry().lines[0]).toHaveLength(3);

    // a position in the middle of each segment
    editor.densifySelection();
    const dense = editor.getGeometry().lines[0].length;
    expect(dense).toBe(5);

    // the positions added are on the line: they go
    editor.simplifySelection(1000);
    expect(editor.getGeometry().lines[0].length).toBeLessThan(dense);
  });

  it('removes the times', () => {
    const editor = create();
    editor.setGeometry({
      point: null,
      lines: [
        [
          [6.8, 45.9, 1000, 100],
          [6.9, 45.9, 1000, 200],
        ],
      ],
    });
    expect(editor.state.hasTimes).toBe(true);

    editor.removeTimes();

    expect(editor.state.hasTimes).toBe(false);
  });

  it('tells its state to the page', () => {
    const onState = vi.fn();
    const editor = create({ onState });

    editor.setGeometry({ point: null, lines: [] });
    click(6.8, 45.9);

    expect(onState).toHaveBeenLastCalledWith(expect.objectContaining({ canUndo: true, empty: false }));
    expect(editor.state.lines).toBe(1);
  });

  describe('the elevations of the terrain model', () => {
    it('fills the unknown ones of the positions drawn, without a step of the history', async () => {
      const elevations = vi.fn(async (lngLats: [number, number][]) => lngLats.map(() => 1234.56));
      const onChange = vi.fn();
      const editor = create({ elevations, onChange });
      editor.setGeometry({ point: null, lines: [] });

      click(6.8, 45.9);
      click(6.9, 45.9);
      await flushPromises();

      expect(elevations).toHaveBeenCalledWith([[6.8, 45.9]]);
      expect(editor.getGeometry().lines[0].map((position) => position[2])).toEqual([1234.6, 1234.6]);
      expect(onChange).toHaveBeenCalledTimes(4);
      // the climbs and descents shown are told
      expect(editor.state.figures.count).toBe(2);
      // one step of the history by position
      editor.undo();
      editor.undo();
      expect(editor.getGeometry().lines.flat()).toHaveLength(0);
    });

    it('asks each position once, and leaves the unknown ones', async () => {
      const elevations = vi.fn(async (lngLats: [number, number][]) => lngLats.map(() => NaN));
      const editor = create({ elevations });
      editor.setGeometry({ point: null, lines: [] });

      click(6.8, 45.9);
      await flushPromises();
      click(6.9, 45.9);
      await flushPromises();

      expect(elevations).toHaveBeenCalledTimes(2);
      expect(editor.getGeometry().lines[0][0][2]).toBeNaN();
    });

    it('ignores the answer once destroyed', async () => {
      let answer: (values: number[]) => void = () => undefined;
      const onChange = vi.fn();
      const editor = create({ elevations: () => new Promise((resolve) => (answer = resolve)), onChange });
      editor.setGeometry({ point: null, lines: [] });
      click(6.8, 45.9);
      onChange.mockClear();

      editor.destroy();
      answer([1000]);
      await flushPromises();

      expect(onChange).not.toHaveBeenCalled();
    });
  });

  describe('while a position is dragged', () => {
    const line = [
      [6.8, 45.9, NaN, NaN],
      [6.9, 45.9, NaN, NaN],
    ];
    const mouse = (type: string, lng: number, lat: number) =>
      map.fire(type, {
        point: pixel(lng, lat),
        lngLat: { lng, lat },
        originalEvent: { button: 0 },
        preventDefault: () => undefined,
      });

    it('gives the drag up when the history changes under it', () => {
      const editor = create();
      editor.setGeometry({ point: null, lines: [] });
      click(6.8, 45.9);
      click(6.9, 45.9);
      container.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      mouse('mousedown', 6.9, 45.9);
      expect(map.dragPan.enabled).toBe(false);

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));

      expect(map.dragPan.enabled).toBe(true);
      expect(() => mouse('mousemove', 7, 46)).not.toThrow();
      expect(editor.getGeometry().lines[0]).toHaveLength(1);
    });

    it('commits a drag as one step', () => {
      const editor = create();
      editor.setGeometry({ point: null, lines: [line.map((p) => [...p])] });

      mouse('mousedown', 6.9, 45.9);
      mouse('mousemove', 7, 46);
      window.dispatchEvent(new MouseEvent('mouseup'));

      expect(editor.getGeometry().lines[0][1].slice(0, 2)).toEqual([7, 46]);
      editor.undo();
      expect(editor.getGeometry().lines[0][1].slice(0, 2)).toEqual([6.9, 45.9]);
    });

    it('publishes the elevations found once the position is dropped, not with its preview', async () => {
      let answer: (values: number[]) => void = () => undefined;
      const onChange = vi.fn();
      const editor = create({ elevations: () => new Promise((resolve) => (answer = resolve)), onChange });
      editor.setGeometry({ point: null, lines: [line.map((p) => [...p])] });
      onChange.mockClear();
      mouse('mousedown', 6.9, 45.9);
      mouse('mousemove', 7, 46);

      answer([1000, 1000]);
      await flushPromises();
      expect(onChange).not.toHaveBeenCalled();

      window.dispatchEvent(new MouseEvent('mouseup'));
      // the drop, then the elevations found
      expect(onChange).toHaveBeenCalledTimes(2);
      expect(editor.getGeometry().lines[0][0][2]).toBe(1000);
    });
  });

  it('gives the drag up when a new geometry replaces the one dragged', () => {
    const editor = create();
    editor.setGeometry({
      point: null,
      lines: [
        [
          [6.8, 45.9, NaN, NaN],
          [6.9, 45.9, NaN, NaN],
          [7, 45.9, NaN, NaN],
        ],
      ],
    });
    map.fire('mousedown', {
      point: pixel(7, 45.9),
      lngLat: { lng: 7, lat: 45.9 },
      originalEvent: { button: 0 },
      preventDefault: () => undefined,
    });
    expect(map.dragPan.enabled).toBe(false);

    editor.setGeometry(
      {
        point: null,
        lines: [
          [
            [1, 1, NaN, NaN],
            [2, 2, NaN, NaN],
          ],
        ],
      },
      { undoable: true }
    );

    expect(map.dragPan.enabled).toBe(true);
    expect(() => map.fire('mousemove', { point: pixel(8, 46), lngLat: { lng: 8, lat: 46 } })).not.toThrow();
    expect(editor.getGeometry().lines[0][1].slice(0, 2)).toEqual([2, 2]);
  });

  it('publishes the elevations found during a drag when another change gives it up', async () => {
    let answer: (values: number[]) => void = () => undefined;
    const onChange = vi.fn();
    const editor = create({ elevations: () => new Promise((resolve) => (answer = resolve)), onChange });
    editor.setGeometry({
      point: null,
      lines: [
        [
          [6.8, 45.9, NaN, NaN],
          [6.9, 45.9, NaN, NaN],
          [7, 45.9, NaN, NaN],
        ],
      ],
    });
    click(7, 45.9);
    const mouse = (type: string, lng: number, lat: number) =>
      map.fire(type, {
        point: pixel(lng, lat),
        lngLat: { lng, lat },
        originalEvent: { button: 0 },
        preventDefault: () => undefined,
      });
    mouse('mousedown', 7, 45.9);
    mouse('mousemove', 7.05, 46);
    answer([1, 2, 3]);
    await flushPromises();

    editor.deleteSelection();

    expect(editor.getGeometry().lines[0].map((position) => position[2])).toEqual([1, 2]);
  });

  it('leaves the lines as they are, and says so, when densifying would give too many positions', () => {
    const onNotice = vi.fn();
    const editor = create({ onNotice, texts: { tooManyPositions: 'too many' } });
    const geometry = { point: null, lines: [Array.from({ length: 60000 }, (_, i) => [i * 1e-4, 0, NaN, NaN])] };
    editor.setGeometry(geometry);

    editor.densifySelection();

    expect(editor.getGeometry()).toBe(geometry);
    expect(onNotice).toHaveBeenCalledWith('too many');
  });

  describe('a long track', () => {
    const long = (count: number): EditGeometry => ({
      point: null,
      lines: [Array.from({ length: count }, (_, i) => [6 + i * 1e-5, 45, 1000, NaN])],
    });
    const vertices = () => features('edit-vertices').length;

    it('draws its positions in view when they are not too many, else only its ends', () => {
      const editor = create();

      editor.setGeometry(long(2000));
      expect(vertices()).toBe(2000);

      // 20 000 positions, all in the view of the map (6.7 to 6.9 of longitude): too many
      editor.setGeometry(long(20000));
      expect(vertices()).toBe(2);
    });

    it('does not set the sources of the geometry again on a move of the pointer', async () => {
      const editor = create();
      editor.setGeometry(long(20000));
      const setData = vi.spyOn(map.getSource('edit-lines') as { setData: () => void }, 'setData');
      const lines = map.data['edit-lines'];

      map.fire('mousemove', { point: pixel(6.5, 45.5), lngLat: { lng: 6.5, lat: 45.5 } });
      map.fire('mousemove', { point: pixel(6.51, 45.5), lngLat: { lng: 6.51, lat: 45.5 } });

      // the frame that draws the move
      await new Promise((resolve) => requestAnimationFrame(resolve));

      expect(setData).not.toHaveBeenCalled();
      expect(map.data['edit-lines']).toBe(lines);
      expect(editor.getGeometry().lines[0]).toHaveLength(20000);
    });
  });

  describe('the label of the segment being drawn', () => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    const move = (lng: number, lat: number) =>
      map.fire('mousemove', { point: pixel(lng, lat), lngLat: { lng, lat }, originalEvent: {} });
    const label = () =>
      state.markers
        .filter((marker) => !marker.removed)
        .find((marker) => marker.element?.className === 'track-editor-label');

    it('shows the distance and the bearing at once, and the elevation when it comes', async () => {
      let answer: (values: number[]) => void = () => undefined;
      const elevations = vi.fn(() => new Promise<number[]>((resolve) => (answer = resolve)));
      const editor = create({ elevations, language: 'en' });
      editor.setGeometry({ point: null, lines: [] });
      click(6, 45);
      elevations.mockClear();

      // 0.01 degree to the north: about 1.1 km
      move(6, 45.01);
      await frame();
      expect(label()?.element?.textContent).toBe('1.1 km · 0°');
      expect(label()?.lngLat).toEqual([6, 45.01]);
      expect(elevations).toHaveBeenCalledWith([[6, 45.01]]);

      answer([2345.4]);
      await flushPromises();
      expect(label()?.element?.textContent).toBe('1.1 km · 0° · 2345 m');
    });

    it('asks the elevation once a frame at most, and drops the answers of the places left', async () => {
      const answers: ((values: number[]) => void)[] = [];
      const elevations = vi.fn(() => new Promise<number[]>((resolve) => answers.push(resolve)));
      const editor = create({ elevations, language: 'en' });
      editor.setGeometry({ point: null, lines: [] });
      click(6, 45);
      elevations.mockClear();
      answers.length = 0;

      move(6.001, 45);
      move(6.002, 45);
      move(6.003, 45);
      await frame();
      // three moves, one frame, one request, for the last place
      expect(elevations).toHaveBeenCalledTimes(1);
      expect(elevations).toHaveBeenLastCalledWith([[6.003, 45]]);

      // the pointer moved again, then the first answer comes late
      move(6.004, 45);
      await frame();
      expect(elevations).toHaveBeenCalledTimes(2);
      answers[0]([100]);
      await flushPromises();
      expect(label()?.element?.textContent).not.toContain('100');
      answers[1]([200]);
      await flushPromises();
      expect(label()?.element?.textContent).toMatch(/ · 90° · 200 m$/);

      // a frame without a new place asks nothing
      map.fire('mousemove', { point: pixel(6.004, 45), lngLat: { lng: 6.004, lat: 45 }, originalEvent: {} });
      await frame();
      expect(elevations).toHaveBeenCalledTimes(2);
    });

    it('shows the segment of the moment when the elevation comes, not the one of the request', async () => {
      let answer: (values: number[]) => void = () => undefined;
      const elevations = vi.fn(() => new Promise<number[]>((resolve) => (answer = resolve)));
      const editor = create({ elevations, language: 'en' });
      editor.setGeometry({ point: null, lines: [] });
      click(6, 45);
      click(6.05, 45);
      move(6.05, 45.05);
      await frame();
      // from the second position, to the north
      expect(label()?.element?.textContent).toBe('5.6 km · 0°');

      // undone while the elevation is on its way, the pointer still: from the first position now
      editor.undo();
      await frame();
      expect(label()?.element?.textContent).toBe('6.8 km · 35°');
      answer([900]);
      await flushPromises();
      expect(label()?.element?.textContent).toBe('6.8 km · 35° · 900 m');
    });

    it('leaves the elevation out when it is unknown (offline), or fails', async () => {
      const editor = create({ elevations: async (lngLats) => lngLats.map(() => NaN) });
      editor.setGeometry({ point: null, lines: [] });
      click(6, 45);

      move(6.01, 45);
      await frame();
      await flushPromises();
      expect(label()?.element?.textContent).toMatch(/^\d.* · 90°$/);
    });

    it('is not drawn without a terrain model, and goes with the drawing', async () => {
      const editor = create();
      editor.setGeometry({ point: null, lines: [] });
      expect(label()).toBeUndefined();
      click(6, 45);
      move(6, 45.001);
      await frame();
      expect(label()?.element?.textContent).toBe('110 m · 0°');

      // Escape: no more drawing
      editor.setDrawing(false);
      await frame();
      expect(label()).toBeUndefined();
    });

    it('is not shown while the pointer is out of the map, or before a first position', async () => {
      const editor = create();
      editor.setGeometry({ point: null, lines: [] });
      move(6, 45);
      await frame();
      expect(label()).toBeUndefined();

      click(6, 45);
      move(6.001, 45);
      await frame();
      expect(label()).toBeDefined();
      map.fire('mouseout', {});
      await frame();
      expect(label()).toBeUndefined();
    });
  });

  it('gives back the elevations found to the positions an undo restores', async () => {
    const editor = create({ elevations: async (lngLats) => lngLats.map(() => 1500) });
    editor.setGeometry({ point: null, lines: [] });
    click(6.8, 45.9);
    click(6.9, 45.9);
    await flushPromises();

    editor.undo();

    expect(editor.getGeometry().lines[0].map((position) => position[2])).toEqual([1500]);
    editor.redo();
    expect(editor.getGeometry().lines[0]).toHaveLength(2);
  });

  it('draws or selects in a rectangle, not both', () => {
    const onState = vi.fn();
    const editor = create({ touch: true, onState });
    editor.setGeometry({ point: null, lines: [[[6.8, 45.9, NaN, NaN]]] });
    editor.setDrawing(true);
    const crosshair = container.querySelector('.track-editor-crosshair')!;
    expect(crosshair.classList.contains('is-visible')).toBe(true);
    expect(features('edit-preview').length).toBeGreaterThan(0);

    editor.setRectangleMode(true);

    expect(editor.state).toMatchObject({ rectangle: true, drawing: false, inserting: false, action: 'rectangle' });
    expect(crosshair.classList.contains('is-visible')).toBe(false);
    expect(features('edit-preview')).toEqual([]);
    expect(onState).toHaveBeenLastCalledWith(expect.objectContaining({ rectangle: true, drawing: false }));

    editor.select({ kind: 'span', span: { line: 0, start: 0, end: 0 } });
    editor.setDrawing(true);

    expect(editor.state).toMatchObject({ rectangle: false, drawing: true, selection: null });
    expect(onState).toHaveBeenLastCalledWith(expect.objectContaining({ rectangle: false, drawing: true }));
  });

  it('starts no rectangle on a button over the map ("Draw here")', () => {
    const editor = create();
    editor.setRectangleMode(true);
    const button = container.appendChild(document.createElement('button'));

    button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));

    expect(map.dragPan.enabled).toBe(true);
  });

  it('lets the map pan again when a rectangle is given up', () => {
    const editor = create();
    editor.setGeometry({ point: null, lines: [[[6.8, 45.9, NaN, NaN]]] });
    editor.setRectangleMode(true);
    container.dispatchEvent(new PointerEvent('pointerdown', { clientX: 10, clientY: 10, button: 0 }));
    expect(map.dragPan.enabled).toBe(false);

    editor.setRectangleMode(false);

    expect(map.dragPan.enabled).toBe(true);
  });

  it('stops inserting when its lines are no longer editable', () => {
    const editor = create();
    editor.setGeometry({
      point: null,
      lines: [
        [
          [6.8, 45.9, NaN, NaN],
          [6.9, 45.9, NaN, NaN],
        ],
      ],
    });
    click(6.8, 45.9);
    editor.toggleInserting();
    expect(editor.state.inserting).toBe(true);

    editor.setOptions({ linesEditable: false });
    click(7, 46);

    expect(editor.state.inserting).toBe(false);
    expect(editor.getGeometry().lines[0]).toHaveLength(2);
  });

  describe('what a click would do (the hint), and the cursor', () => {
    const line = [
      [6.8, 45.9, NaN, NaN],
      [6.9, 45.9, NaN, NaN],
    ];
    const move = (lng: number, lat: number, originalEvent: Record<string, unknown> = {}) =>
      map.fire('mousemove', { point: pixel(lng, lat), lngLat: { lng, lat }, originalEvent });

    it('says it over a position, a line or the map, and nothing with the mouse out of the map', () => {
      const editor = create();
      editor.setGeometry({ point: null, lines: [line] });
      expect(editor.state.action).toBeNull();

      move(6.9, 45.9);
      expect(editor.state.action).toBe('select');
      expect(map.canvas.style.cursor).toBe('pointer');

      move(6.9, 45.9, { ctrlKey: true });
      expect(editor.state.action).toBe('delete');

      click(6.9, 45.9);
      move(6.9, 45.9);
      expect(editor.state.action).toBe('unselect');

      move(6.85, 45.9);
      expect(editor.state.action).toBe('insert');
      expect(map.canvas.style.cursor).toBe('copy');

      editor.setDrawing(true);
      move(7, 46);
      expect(editor.state.action).toBe('add');
      expect(map.canvas.style.cursor).toBe('crosshair');

      map.fire('mouseout', {});
      expect(editor.state.action).toBeNull();
    });

    it('keeps the cursor of a position when it draws again', () => {
      const editor = create();
      editor.setGeometry({ point: null, lines: [line] });
      editor.setDrawing(true);

      move(6.9, 45.9);
      editor.select(null);

      expect(map.canvas.style.cursor).toBe('pointer');
    });

    it('says nothing when a modifier makes a click on the map do nothing', () => {
      const editor = create();
      editor.setGeometry({ point: null, lines: [line] });
      editor.setDrawing(true);

      move(7, 46, { shiftKey: true });

      expect(editor.state.action).toBeNull();
    });

    it('says nothing of the rectangle with the mouse out of the map', () => {
      const editor = create();
      editor.setGeometry({ point: null, lines: [line] });
      editor.setRectangleMode(true);
      expect(editor.state.action).toBeNull();

      move(7, 46);
      expect(editor.state.action).toBe('rectangle');
    });

    it('updates under a still mouse when the position under it is deleted', () => {
      const editor = create();
      editor.setGeometry({ point: null, lines: [[...line, [7, 45.9, NaN, NaN]]] });
      click(6.9, 45.9);
      move(6.9, 45.9);
      expect(editor.state.action).toBe('unselect');

      editor.deleteSelection();

      expect(editor.state.action).toBe('insert');
      expect(map.canvas.style.cursor).toBe('copy');
    });

    it('adds at the centre in the touch mode, wherever the finger is', () => {
      const editor = create({ touch: true });
      editor.setGeometry({ point: null, lines: [] });

      expect(editor.state.action).toBe('add');
    });
  });

  it('draws after a position by its "Draw here" button, a tap on it not reaching the map', () => {
    const editor = create({ touch: true, texts: { drawHere: 'Draw here' } });
    editor.setGeometry({
      point: null,
      lines: [
        [
          [6.8, 45.9, NaN, NaN],
          [6.9, 45.9, NaN, NaN],
        ],
      ],
    });
    editor.select({ kind: 'vertex', vertex: { line: 0, index: 0 } });
    const element = state.markers.at(-1)!.getElement();
    const reached = vi.fn();
    container.addEventListener('touchstart', reached);
    container.append(element);

    element.dispatchEvent(new Event('touchstart', { bubbles: true }));
    element.click();

    expect(element.textContent).toBe('Draw here');
    expect(reached).not.toHaveBeenCalled();
    expect(editor.state.inserting).toBe(true);
  });

  it('adds after a position at the first tap once "Draw here" is tapped (touch mode)', () => {
    const editor = create({ touch: true });
    editor.setGeometry({
      point: null,
      lines: [
        [
          [6.8, 45.9, NaN, NaN],
          [6.9, 45.9, NaN, NaN],
        ],
      ],
    });
    editor.setDrawing(false);
    click(6.8, 45.9);
    expect(editor.state.moving).toBe(true);

    editor.toggleInserting();
    expect(editor.state).toMatchObject({ moving: false, inserting: true, action: 'add-after' });
    click(7, 46);

    expect(editor.getGeometry().lines[0]).toHaveLength(3);
  });

  it('turns the zoom by a tap then a drag off, and back on', () => {
    const tapDragZoom = { enabled: true, enable: vi.fn(), disable: vi.fn(), isEnabled: () => true };
    map = new FakeMap({ style: { version: 8, sources: {}, layers: [] }, container });
    Object.assign(map.touchZoomRotate, { _tapDragZoom: tapDragZoom });
    editor = new TrackEditor(map as unknown as MapLibreMap, { touch: true });
    expect(tapDragZoom.disable).toHaveBeenCalled();

    editor.destroy();
    expect(tapDragZoom.enable).toHaveBeenCalled();
  });

  describe('destroy', () => {
    it('removes its layers and sources, and stops listening', () => {
      const editor = create();
      editor.setGeometry({ point: null, lines: [] });

      editor.destroy();

      expect(EDITOR_LAYER_IDS.some((id) => map.getLayer(id))).toBe(false);
      expect(Object.keys(map.style.sources).filter((id) => id.startsWith('edit-'))).toEqual([]);
      expect(container.querySelector('.track-editor-rectangle')).toBeNull();
      expect([...map.listeners.values()].flat()).toEqual([]);
    });

    it('removes the listeners of the document and the window', () => {
      const added = vi.spyOn(document, 'addEventListener');
      const removed = vi.spyOn(document, 'removeEventListener');
      const windowAdded = vi.spyOn(window, 'addEventListener');
      const windowRemoved = vi.spyOn(window, 'removeEventListener');
      const editor = create();

      editor.destroy();

      for (const [spy, spyRemoved] of [
        [added, removed],
        [windowAdded, windowRemoved],
      ]) {
        const callbacks = (spyRemoved as typeof removed).mock.calls.map(([type, callback]) => [type, callback]);
        for (const [type, callback] of (spy as typeof added).mock.calls) {
          if (typeof callback === 'function' && String(type).match(/keydown|pointer|mouseup/)) {
            expect(callbacks).toContainEqual([type, callback]);
          }
        }
      }
    });

    it('can be called twice', () => {
      const editor = create();

      editor.destroy();

      expect(() => editor.destroy()).not.toThrow();
    });
  });
});

describe('TrackEditor in a tilted view', () => {
  // above a pixel of y = 40000 (40 degrees of latitude in the fake map), the sky: the positions given for it are on
  // the screen elsewhere
  const SKY = 40000;
  const createTilted = (options: TrackEditorOptions = {}) => {
    const editor = create(options);
    map.pitch = 60;
    const unproject = map.unproject.bind(map);
    map.unproject = ([x, y]: [number, number]) => unproject([x, y < SKY ? SKY + 1000 : y]);
    return editor;
  };

  it('adds no position for a click in the sky', () => {
    const editor = createTilted();
    editor.setGeometry({ point: null, lines: [] });

    // as the map gives it in the sky: a position seen elsewhere
    map.fire('click', { point: pixel(6.8, 39), lngLat: { lng: 6.8, lat: 41 }, originalEvent: {} });
    expect(editor.getGeometry().lines.flat()).toEqual([]);

    click(6.8, 45.9);
    expect(editor.getGeometry().lines.flat()).toHaveLength(1);
  });

  it('keeps a position dragged into the sky where it was last on the ground', () => {
    const editor = createTilted();
    editor.setGeometry({ point: null, lines: [[[6.8, 45.9, NaN, NaN]]] });
    const mouse = (type: string, lng: number, lat: number) =>
      map.fire(type, {
        point: pixel(lng, lat),
        // as the map gives it in the sky
        lngLat: { lng, lat: Math.max(lat, 41) },
        originalEvent: { button: 0 },
        preventDefault: () => undefined,
      });

    mouse('mousedown', 6.8, 45.9);
    mouse('mousemove', 6.81, 45.91);
    mouse('mousemove', 6.82, 30);
    window.dispatchEvent(new MouseEvent('mouseup'));

    expect(positions(editor.getGeometry())).toEqual([[[6.81, 45.91]]]);
  });

  it('selects a position of a rotated map, whose corners of the screen are not those of its box', () => {
    const editor = create();
    // turned by 45°: two opposite corners of a square of the screen are on the same meridian
    const half = Math.SQRT1_2;
    map.unproject = ([x, y]: [number, number]) => ({
      lng: ((x - y) * half) / 1000,
      lat: ((x + y) * half) / 1000,
    });
    map.project = ([lng, lat]: [number, number]) => ({
      x: (lng + lat) * half * 1000,
      y: (lat - lng) * half * 1000,
    });
    editor.setGeometry({ point: null, lines: [[[6.8, 45.9, NaN, NaN]]] });
    const { x, y } = map.project([6.8, 45.9]);

    map.fire('click', { point: { x: x + 4, y }, lngLat: { lng: 6.8, lat: 45.9 }, originalEvent: {} });

    expect(editor.state.selection).toBe('vertex');
  });

  it('leaves the position moved with the map where it is when interrupted, before the camera changes', () => {
    const onChange = vi.fn();
    const editor = createTilted({ touch: true, onChange });
    editor.setGeometry({ point: null, lines: [[[6.8, 45.9, NaN, NaN]]] });
    click(6.8, 45.9);
    expect(editor.state.moving).toBe(true);

    editor.interrupt();
    map.fire('move');

    expect(editor.state.moving).toBe(false);
    expect(positions(editor.getGeometry())).toEqual([[[6.8, 45.9]]]);
  });

  it('does not move a position into the sky with the map (touch mode)', () => {
    const editor = createTilted({ touch: true });
    editor.setGeometry({ point: null, lines: [[[6.8, 45.9, NaN, NaN]]] });
    click(6.8, 45.9);
    // the view tilted further: the place of the position on the screen is now over the sky
    map.unproject = () => ({ lng: 7, lat: 60 });

    map.fire('move');
    map.fire('moveend');

    expect(positions(editor.getGeometry())).toEqual([[[6.8, 45.9]]]);
  });

  describe('the drawing modes', () => {
    // the ways are answered when the test says
    type Answer = (path: number[][] | null) => Promise<void>;
    const following = (options: TrackEditorOptions = {}) => {
      const answers: Answer[] = [];
      const follow = vi.fn(
        () =>
          new Promise<number[][] | null>((resolve) =>
            answers.push(async (path) => {
              resolve(path);
              await flushPromises();
            })
          )
      );
      const editor = create({ mode: 'paths', follow: { paths: follow }, ...options });
      editor.setGeometry({ point: null, lines: [] });
      return { editor, follow, answers };
    };

    it('draws a straight line at once, and bends it along the path once found, its ends on the path', async () => {
      const onChange = vi.fn();
      const { editor, follow, answers } = following({ onChange });
      click(6, 45);
      expect(follow).not.toHaveBeenCalled();
      click(6.1, 45);
      expect(follow).toHaveBeenCalledWith([6, 45], [6.1, 45], expect.any(AbortSignal));
      expect(positions(editor.getGeometry())).toEqual([
        [
          [6, 45],
          [6.1, 45],
        ],
      ]);
      expect(editor.state.following).toBe(true);

      onChange.mockClear();
      const path = [
        [6.0001, 45],
        [6.05, 45.02],
        [6.0999, 45],
      ];
      await answers[0](path);
      expect(positions(editor.getGeometry())).toEqual([path]);
      expect(editor.state.following).toBe(false);
      expect(onChange).toHaveBeenCalledTimes(1);

      // one step for a click, the way included
      editor.undo();
      expect(positions(editor.getGeometry())).toEqual([[[6, 45]]]);
      editor.redo();
      expect(positions(editor.getGeometry())).toEqual([path]);
    });

    it('keeps a position that is far from the path, and joins it', async () => {
      const { editor, answers } = following();
      click(6, 45);
      click(6.1, 45);
      await answers[0]([
        [6, 45],
        [6.07, 45],
      ]);
      expect(positions(editor.getGeometry())).toEqual([
        [
          [6, 45],
          [6.07, 45],
          [6.1, 45],
        ],
      ]);
    });

    it('bends the lines of quick clicks, whatever the order of the answers', async () => {
      const first = [
        [6, 45],
        [6.05, 45.02],
        [6.0999, 45],
      ];
      const second = [
        [6.0999, 45],
        [6.15, 45.02],
        [6.2, 45],
      ];
      for (const order of [
        [0, 1],
        [1, 0],
      ]) {
        const { editor, answers } = following();
        click(6, 45);
        click(6.1, 45);
        click(6.2, 45);
        for (const i of order) await answers[i]([first, second][i]);
        // one position where the two ways meet
        expect(positions(editor.getGeometry())).toEqual([[...first, ...second.slice(1)]]);
        editor.destroy();
      }
    });

    it('drops the path of a line that was undone or changed, and finds it again with a redo', async () => {
      const { editor, answers } = following();
      click(6, 45);
      click(6.1, 45);
      editor.undo();
      const path = [
        [6, 45],
        [6.05, 45.02],
        [6.1, 45],
      ];
      await answers[0](path);
      expect(positions(editor.getGeometry())).toEqual([[[6, 45]]]);
      editor.redo();
      expect(positions(editor.getGeometry())).toEqual([path]);

      click(6.2, 45);
      // the last position deleted: nothing to bend
      click(6.2, 45, { shiftKey: true });
      await answers[1]([
        [6.1, 45],
        [6.15, 45.02],
        [6.2, 45],
      ]);
      expect(positions(editor.getGeometry())).toEqual([path]);
    });

    it('keeps the straight line and says so without a path', async () => {
      const onNotice = vi.fn();
      const { editor, answers } = following({ onNotice, texts: { noPath: 'No path' } });
      click(6, 45);
      click(6.1, 45);
      await answers[0](null);
      expect(onNotice).toHaveBeenCalledWith('No path');
      expect(positions(editor.getGeometry())[0]).toHaveLength(2);
      expect(editor.state.following).toBe(false);
    });

    it('says so when a redo brings back a way that was not found', async () => {
      const onNotice = vi.fn();
      const { editor, answers } = following({ onNotice, texts: { noPath: 'No path' } });
      click(6, 45);
      click(6.1, 45);
      editor.undo();
      await answers[0](null);
      expect(onNotice).not.toHaveBeenCalled();
      editor.redo();
      expect(onNotice).toHaveBeenCalledWith('No path');
      editor.undo();
      editor.redo();
      expect(onNotice).toHaveBeenCalledTimes(1);
    });

    it('does not bend a segment drawn again where one was removed', async () => {
      const { editor, answers } = following();
      click(6, 45);
      click(6.1, 45);
      editor.clear();
      editor.setMode('straight');
      click(6, 45);
      click(6.1, 45);
      await answers[0]([
        [6, 45],
        [6.05, 45.02],
        [6.1, 45],
      ]);
      expect(positions(editor.getGeometry())).toEqual([
        [
          [6, 45],
          [6.1, 45],
        ],
      ]);
    });

    it('looks for no path in the straight mode', () => {
      const { editor, follow } = following();
      editor.setMode('straight');
      click(6, 45);
      click(6.1, 45);
      expect(follow).not.toHaveBeenCalled();
      expect(editor.state).toMatchObject({ mode: 'straight', drawing: true });
    });

    describe('freehand', () => {
      const pointer = (target: EventTarget, type: string, x: number, y: number, init: object = {}) =>
        target.dispatchEvent(
          Object.assign(new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y }), {
            pointerId: 1,
            isPrimary: true,
            ...init,
          })
        );
      const freehand = () => {
        const onChange = vi.fn();
        const editor = create({ onChange });
        editor.setGeometry({ point: null, lines: [] });
        editor.setMode('freehand');
        return { editor, onChange };
      };

      it('draws the line that a drag follows, in one step, and lets the map pan again', () => {
        const { editor, onChange } = freehand();
        const pan = vi.spyOn(map.dragPan, 'enable');
        pointer(container, 'pointerdown', 6000, 45000);
        for (let x = 6010; x <= 6100; x += 10) pointer(window, 'pointermove', x, 45000 + (x === 6050 ? 40 : 0));
        expect(onChange).not.toHaveBeenCalled();
        pointer(window, 'pointerup', 6100, 45000);

        const line = positions(editor.getGeometry())[0];
        expect(line[0]).toEqual([6, 45]);
        expect(line.at(-1)).toEqual([6.1, 45]);
        // the straight parts have fewer points, the peak is kept
        expect(line).toContainEqual([6.05, 45.04]);
        expect(onChange).toHaveBeenCalledTimes(1);
        expect(pan).toHaveBeenCalled();

        // the next line goes on from it
        pointer(container, 'pointerdown', 6110, 45000);
        pointer(window, 'pointermove', 6150, 45000);
        pointer(window, 'pointerup', 6150, 45000);
        expect(editor.getGeometry().lines).toHaveLength(1);
        editor.undo();
        expect(positions(editor.getGeometry())[0]).toEqual(line);
      });

      it('gives up the line being drawn when drawing stops, or with an undo', () => {
        const { editor, onChange } = freehand();
        click(6, 45);
        onChange.mockClear();
        pointer(container, 'pointerdown', 6010, 45000);
        pointer(window, 'pointermove', 6050, 45000);
        editor.setDrawing(false);
        pointer(window, 'pointerup', 6050, 45000);
        expect(positions(editor.getGeometry())).toEqual([[[6, 45]]]);
        expect(onChange).not.toHaveBeenCalled();

        editor.setDrawing(true);
        pointer(container, 'pointerdown', 6010, 45000);
        pointer(window, 'pointermove', 6050, 45000);
        editor.undo();
        editor.redo();
        expect(positions(editor.getGeometry())).toEqual([[[6, 45]]]);
      });

      it('adds a point with a click, and gives the map to a second finger', () => {
        const { editor, onChange } = freehand();
        pointer(container, 'pointerdown', 6000, 45000);
        pointer(window, 'pointermove', 6002, 45000);
        pointer(window, 'pointerup', 6002, 45000);
        click(6, 45);
        expect(positions(editor.getGeometry())).toEqual([[[6, 45]]]);

        onChange.mockClear();
        pointer(container, 'pointerdown', 6010, 45000);
        pointer(window, 'pointermove', 6050, 45000);
        pointer(container, 'pointerdown', 6200, 45000, { pointerId: 2, isPrimary: false });
        pointer(window, 'pointerup', 6050, 45000);
        expect(positions(editor.getGeometry())).toEqual([[[6, 45]]]);
        expect(onChange).not.toHaveBeenCalled();
      });
    });
  });
});
