// @vitest-environment node
import { readFileSync, existsSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

// vitest runs from the project root
const root = process.cwd();
const html = readFileSync(`${root}/index.html`, 'utf-8');

describe('index.html', () => {
  it('points the structured data logo to a file served as is', () => {
    const json = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1];
    const { pathname } = new URL(JSON.parse(json).logo);

    // public/ files keep their name; /assets/ only holds hashed build output, so a fixed name there is a 404
    expect(pathname.startsWith('/assets/')).toBe(false);
    expect(existsSync(`${root}/public${pathname}`)).toBe(true);
  });

  describe('theme of the splash screen', () => {
    const script = html.match(/<script [^>]*data-c2c-theme>([\s\S]*?)<\/script>/)![1];

    // runs the inline script on a fake page, and returns the theme it sets
    const themeFor = (getItem: () => string | null, systemDark: boolean) => {
      const attributes: Record<string, string> = {};
      const style = { colorScheme: '' };
      const documentElement = {
        setAttribute: (name: string, value: string) => (attributes[name] = value),
        style,
      };
      const window = { localStorage: { getItem }, matchMedia: () => ({ matches: systemDark }) };
      new Function('window', 'document', script)(window, { documentElement });
      expect(style.colorScheme).toBe(attributes['data-theme']);
      return attributes['data-theme'];
    };
    const stored = (theme: string) => () => JSON.stringify({ theme });

    it('is the chosen one, whatever the system says', () => {
      expect(themeFor(stored('dark'), false)).toBe('dark');
      expect(themeFor(stored('light'), true)).toBe('light');
    });

    it('follows the system when auto', () => {
      expect(themeFor(stored('auto'), true)).toBe('dark');
      expect(themeFor(stored('auto'), false)).toBe('light');
    });

    it('is light without a usable setting, as in the app', () => {
      expect(themeFor(() => null, true)).toBe('light');
      expect(themeFor(() => '{', true)).toBe('light');
      expect(themeFor(stored('purple'), true)).toBe('light');
      const blocked = () => {
        throw new Error('SecurityError');
      };
      expect(themeFor(blocked, true)).toBe('light');
    });

    it('uses the dark colors of the app', () => {
      const tokens = readFileSync(`${root}/src/App.vue`, 'utf-8');
      const token = (name: string) => tokens.match(new RegExp(`${name}: (#\\w+);`))![1];
      expect(html).toContain(`background-color: ${token('--app-dark-background')} !important;`);
      expect(html).toContain(`fill: ${token('--app-dark-text-strong')};`);
    });
  });
});
