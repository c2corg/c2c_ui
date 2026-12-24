import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, defineComponent, h } from 'vue';

import { FakeMap, resetMocks, state } from './maplibre-mock';
import { createPopup, panToShow } from './overlay-popup';

vi.mock('maplibre-gl', () => import('@/components/map/maplibre-mock'));

const Card = defineComponent({
  props: { title: { type: String, default: '' } },
  emits: ['close'],
  setup:
    (props, { emit }) =>
    () =>
      h('div', { class: 'card' }, [props.title, h('button', { onClick: () => emit('close') })]),
});

const newPopup = () => {
  const map = new FakeMap({
    container: document.createElement('div'),
    style: { version: 8, sources: {}, layers: [] },
  } as never);
  const popup = createPopup(map as never, createApp({})._context);
  return { popup, fake: state.popups[0], content: () => state.popups[0].content as HTMLElement };
};

beforeEach(() => resetMocks());
afterEach(() => vi.restoreAllMocks());

describe('createPopup', () => {
  it('shows the card, and takes it away when it is closed', () => {
    const { popup, fake, content } = newPopup();
    popup.open([6, 45], Card, { title: 'A' });
    expect(fake.isOpen()).toBe(true);
    expect(content().textContent).toBe('A');
    popup.close();
    expect(fake.isOpen()).toBe(false);
    expect(content().querySelector('.card')).toBeNull();
  });
  it('shows the new card, not an empty one, when it replaces the one open', () => {
    const { popup, fake, content } = newPopup();
    popup.open([6, 45], Card, { title: 'A' });
    popup.open([6, 46], Card, { title: 'B' });
    expect(fake.isOpen()).toBe(true);
    expect(fake.lngLat).toEqual([6, 46]);
    expect(content().querySelectorAll('.card')).toHaveLength(1);
    expect(content().textContent).toBe('B');
  });
  it('unmounts the card when the user closes it with its own button', () => {
    const { popup, fake, content } = newPopup();
    popup.open([6, 45], Card, { title: 'A' });
    content().querySelector('button')!.click();
    expect(fake.isOpen()).toBe(false);
    expect(content().querySelector('.card')).toBeNull();
    expect(popup.isOpen()).toBe(false);
  });
  it('tells when a card opens and goes', () => {
    const toggled: boolean[] = [];
    const map = new FakeMap({
      container: document.createElement('div'),
      style: { version: 8, sources: {}, layers: [] },
    } as never);
    const popup = createPopup(map as never, createApp({})._context, (open) => toggled.push(open));
    popup.open([6, 45], Card, { title: 'A' });
    popup.open([6, 46], Card, { title: 'B' });
    expect(toggled.at(-1)).toBe(true);
    popup.close();
    expect(toggled.at(-1)).toBe(false);
  });
  it('is closed only by its owner, when there is one', () => {
    const { popup, fake } = newPopup();
    const mine = Symbol('mine');
    const other = Symbol('other');
    popup.open([6, 45], Card, {}, mine);
    expect(popup.isOpen()).toBe(true);
    expect(popup.isOpen(mine)).toBe(true);
    expect(popup.isOpen(other)).toBe(false);
    popup.close(other);
    expect(fake.isOpen()).toBe(true);
    popup.open([6, 46], Card, {}, other);
    popup.close(mine);
    expect(fake.isOpen()).toBe(true);
    expect(popup.isOpen(other)).toBe(true);
    popup.close(other);
    expect(fake.isOpen()).toBe(false);
    expect(popup.isOpen(other)).toBe(false);
    // without an owner: whatever is open
    popup.open([6, 45], Card, {}, mine);
    popup.close();
    expect(fake.isOpen()).toBe(false);
  });
});

const rect = (left: number, top: number, right: number, bottom: number) =>
  ({ left, top, right, bottom, width: right - left, height: bottom - top }) as DOMRect;

describe('panToShow', () => {
  const container = rect(0, 0, 800, 600);
  const padding = { top: 10, right: 40, bottom: 40, left: 10 };
  it('does not move the map for a card that is whole in it, with a margin', () => {
    expect(panToShow(rect(100, 100, 400, 300), container)).toEqual([0, 0]);
    expect(panToShow(rect(10, 10, 760, 560), container)).toEqual([0, 0]);
  });
  it('moves the map to bring a card cut on the right or at the bottom into it, with a margin', () => {
    expect(panToShow(rect(600, 100, 900, 300), container, padding)).toEqual([140, 0]);
    expect(panToShow(rect(100, 450, 400, 700), container, padding)).toEqual([0, 140]);
    // the card at the edge is under the scale and the attribution
    expect(panToShow(rect(500, 400, 790, 590), container)).toEqual([30, 30]);
  });
  it('moves it the other way for a card cut on the left or at the top', () => {
    expect(panToShow(rect(-50, -20, 200, 100), container)).toEqual([-60, -30]);
  });
  it('shows the top left corner of a card bigger than the map', () => {
    expect(panToShow(rect(100, 100, 1100, 900), container)).toEqual([90, 90]);
  });
});

describe('createPopup, in a small map', () => {
  let resized: (() => void) | undefined;
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resized = callback;
        }
        observe() {}
        disconnect() {}
      }
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  const open = (card: DOMRect, container: DOMRect) => {
    const map = new FakeMap({
      container: document.createElement('div'),
      style: { version: 8, sources: {}, layers: [] },
    } as never);
    vi.spyOn(map.getContainer(), 'getBoundingClientRect').mockReturnValue(container);
    const popup = createPopup(map as never, createApp({})._context);
    popup.open([6, 45], Card, { title: 'A' });
    vi.spyOn(state.popups[0].content as HTMLElement, 'getBoundingClientRect').mockReturnValue(card);
    return { map, popup };
  };

  it('moves the map when the card opens cut by its edge, and not when it is whole', () => {
    const cut = open(rect(700, 100, 1000, 400), rect(0, 0, 800, 600));
    resized!();
    expect(cut.map.pans).toEqual([{ by: [240, 0], options: { duration: 250 } }]);

    const whole = open(rect(100, 100, 400, 400), rect(0, 0, 800, 600));
    resized!();
    expect(whole.map.pans).toEqual([]);
  });
  it('does nothing for a card that has no size yet', () => {
    const { map } = open(rect(0, 0, 0, 0), rect(0, 0, 800, 600));
    resized!();
    expect(map.pans).toEqual([]);
  });
});
