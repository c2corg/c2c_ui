import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, defineComponent, h } from 'vue';

import { createPopup } from './popup';

import { FakeMap, resetMocks, state } from '@/components/map/maplibre-mock';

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
