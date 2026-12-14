import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it, vi } from 'vitest';
import type { App, Component } from 'vue';

import install from './generic-components';

import DocumentCard from '@/components/cards/DocumentCard.vue';
import InputDate from '@/components/generics/inputs/InputDate.vue';
import InputDocument from '@/components/generics/inputs/InputDocument.vue';
import C2cMap from '@/components/map/C2cMap.vue';

// vitest runs from the repository root
const genericsDir = resolve('src/components/generics');

describe('generic-components', () => {
  const Vue = { component: vi.fn<(name: string, component: Component) => void>() };
  install(Vue as unknown as App);
  const registered = new Map(Vue.component.mock.calls);

  it('registers every component of components/generics, in kebab-case', () => {
    const files = readdirSync(genericsDir, { recursive: true, encoding: 'utf8' }).filter((file) =>
      file.endsWith('.vue')
    );

    const generics = [...registered.keys()].filter((name) => !['DocumentCard', 'MapView'].includes(name));
    expect(generics).toHaveLength(files.length);
    expect(registered.has('loading-notification')).toBe(true);
    expect(registered.has('document-rating')).toBe(true);
  });

  it('registers components of sub folders under their file name only', () => {
    // components/generics/inputs/InputDate.vue => input-date
    expect([...registered.keys()].some((name) => name.includes('/') || name.startsWith('inputs'))).toBe(false);
  });

  it('loads the form inputs on first use, but the search box of the navigation bar', async () => {
    const inputDate = registered.get('input-date') as { __asyncLoader?: () => Promise<Component> };
    expect(inputDate).not.toBe(InputDate);
    expect(inputDate.__asyncLoader).toBeTypeOf('function');
    expect(await inputDate.__asyncLoader!()).toBe(InputDate);

    expect(registered.get('input-document')).toBe(InputDocument);
  });

  it('registers the DocumentCard component', () => {
    expect(registered.get('DocumentCard')).toBe(DocumentCard);
  });

  it('loads the MapView component (MapLibre) on first use, not at startup', async () => {
    const mapView = registered.get('MapView') as { __asyncLoader?: () => Promise<Component> };
    expect(mapView).not.toBe(C2cMap);
    expect(mapView.__asyncLoader).toBeTypeOf('function');
    expect(await mapView.__asyncLoader!()).toBe(C2cMap);
  });

  it('registers real components, not module namespaces', () => {
    registered.forEach((component) => expect(component).not.toHaveProperty('default'));
  });
});
