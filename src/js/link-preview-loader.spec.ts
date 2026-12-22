import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const loaded = vi.hoisted(() => ({ times: 0, previewOnHover: vi.fn(), closeGoneLinkPreview: vi.fn() }));
vi.mock('@/js/link-preview', () => {
  loaded.times++;
  return { previewOnHover: loaded.previewOnHover, closeGoneLinkPreview: loaded.closeGoneLinkPreview };
});

const target = (documentType: string) => ({ documentType, id: 12, lang: 'fr', path: '/' });
const anchor = document.createElement('a');

describe('link-preview-loader', () => {
  let loader: typeof import('@/js/link-preview-loader');
  let hover = true;

  beforeEach(async () => {
    vi.resetModules();
    loaded.times = 0;
    hover = true;
    vi.stubGlobal('matchMedia', () => ({ matches: hover }));
    loader = await import('@/js/link-preview-loader');
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('loads nothing without a mouse, nor without a link to preview', async () => {
    hover = false;
    loader.addLinkPreview(anchor, target('route'));
    hover = true;
    loader.addLinkPreview(anchor, target('area'));
    loader.closeGoneLinkPreview();
    await flushPromises();
    expect(loaded.times).toBe(0);
  });

  it('loads the previews once with a mouse', async () => {
    loader.addLinkPreview(anchor, target('route'));
    loader.addLinkPreview(anchor, target('book'));
    loader.closeGoneLinkPreview();
    await vi.waitFor(() => expect(loaded.closeGoneLinkPreview).toHaveBeenCalled());
    expect(loaded.times).toBe(1);
    expect(loaded.previewOnHover.mock.calls).toEqual([
      [anchor, target('route'), true],
      [anchor, target('book'), true],
    ]);
  });

  it('opens no preview for the focused link after Escape while they load', async () => {
    loader.addLinkPreview(anchor, target('image'));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await flushPromises();
    await vi.waitFor(() => expect(loaded.previewOnHover).toHaveBeenCalledWith(anchor, target('image'), false));
  });
});
