// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { type LayerPanelSection, layerPanelOrder, type MapPointerHandler, pointerHandlers } from './map-extension';

const handler = (priority: number, name: string): MapPointerHandler & { name: string } => ({ priority, name });
const names = (chain: ReturnType<typeof pointerHandlers>) =>
  chain.list().map((h) => (h as unknown as { name: string }).name);

describe('pointerHandlers', () => {
  it('runs the lower priorities first, the handlers of the same priority in the order they were added', () => {
    const chain = pointerHandlers();
    chain.add(handler(100, 'documents'));
    chain.add(handler(0, 'editor'));
    chain.add(handler(50, 'first of 50'));
    chain.add(handler(50, 'second of 50'));
    chain.add(handler(10, 'view3d'));
    expect(names(chain)).toEqual(['editor', 'view3d', 'first of 50', 'second of 50', 'documents']);
  });
  it('removes a handler with the function it gave back, once', () => {
    const chain = pointerHandlers();
    const remove = chain.add(handler(1, 'a'));
    chain.add(handler(2, 'b'));
    remove();
    remove();
    expect(names(chain)).toEqual(['b']);
  });
  it('lists a copy: a handler may remove itself while an event runs', () => {
    const chain = pointerHandlers();
    chain.add(handler(1, 'a'));
    const listed = chain.list();
    chain.add(handler(2, 'b'));
    expect(listed).toHaveLength(1);
  });
});

describe('layerPanelOrder', () => {
  it('keeps the order asked for, each section once, and puts those left out after, in the usual order', () => {
    expect(layerPanelOrder(['overlays', 'owner', 'slopes', 'basemaps'])).toEqual([
      'overlays',
      'owner',
      'slopes',
      'basemaps',
      'terrain',
    ]);
    expect(layerPanelOrder(['slopes', 'slopes', 'owner'])).toEqual([
      'slopes',
      'owner',
      'basemaps',
      'overlays',
      'terrain',
    ]);
    expect(layerPanelOrder([])).toEqual(['owner', 'basemaps', 'slopes', 'overlays', 'terrain']);
    // a name of no section is dropped
    expect(layerPanelOrder(['nothing' as LayerPanelSection, 'terrain'])[0]).toBe('terrain');
  });
});
