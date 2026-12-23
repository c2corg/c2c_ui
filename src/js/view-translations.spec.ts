// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

const loadView = vi.fn<(view: string) => Promise<void>>();
vi.mock('@/stores/language', () => ({ useLanguageStore: () => ({ loadView }) }));

const { preloadView, translatedView } = await import('./view-translations');

const component = { name: 'RouteView' };

describe('translatedView', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    loadView.mockReset();
  });

  it('loads the view with its dictionary', async () => {
    let translated!: () => void;
    loadView.mockReturnValue(new Promise((resolve) => (translated = resolve)));
    const load = vi.fn(() => Promise.resolve({ default: component }));
    let loaded = false;

    const view = translatedView('document/RouteView', load)().then((result) => {
      loaded = true;
      return result;
    });
    expect(load).toHaveBeenCalled();
    expect(loadView).toHaveBeenCalledWith('document/RouteView');
    await new Promise((resolve) => setTimeout(resolve));
    expect(loaded).toBe(false);

    translated();
    await expect(view).resolves.toEqual({ default: component });
  });

  it('waits for the dictionary a few seconds at most', async () => {
    vi.useFakeTimers();
    loadView.mockReturnValue(new Promise(() => {}));

    const view = translatedView('document/RouteView', () => Promise.resolve(component))();
    await vi.advanceTimersByTimeAsync(3000);

    await expect(view).resolves.toBe(component);
  });

  it('loads the view untranslated when its dictionary cannot be loaded', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    loadView.mockRejectedValue(new Error('Translations: answered 500'));

    await expect(translatedView('document/RouteView', () => Promise.resolve(component))()).resolves.toBe(component);
    expect(error).toHaveBeenCalled();
  });

  it('fails as the view fails to load', async () => {
    loadView.mockResolvedValue();

    await expect(translatedView('document/RouteView', () => Promise.reject(new Error('chunk')))()).rejects.toThrow(
      'chunk'
    );
  });

  it('preloads a view with its dictionary, failing as it fails, without a wait limit', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    loadView.mockRejectedValue(new Error('Translations: answered 404'));
    const view = translatedView('document/RouteView', () => Promise.resolve(component));

    await expect(preloadView(view)).rejects.toThrow('404');

    loadView.mockResolvedValue();
    await expect(preloadView(view)).resolves.toEqual([component, undefined]);
    // a view without a dictionary
    await expect(preloadView(() => Promise.resolve(component))).resolves.toEqual([component, undefined]);
  });

  it('preloads the dictionary of a view already loaded, which the router keeps in place of its loader', async () => {
    loadView.mockResolvedValue();
    await translatedView('document/RouteView', () => Promise.resolve({ default: component }))();
    loadView.mockClear();
    loadView.mockRejectedValue(new Error('Translations: answered 404'));

    await expect(preloadView(component)).rejects.toThrow('404');
    expect(loadView).toHaveBeenCalledWith('document/RouteView');
    // a component that isn't a view of translatedView()
    loadView.mockClear();
    await expect(preloadView({ name: 'Other' })).resolves.toEqual([{ name: 'Other' }, undefined]);
    expect(loadView).not.toHaveBeenCalled();
  });
});
