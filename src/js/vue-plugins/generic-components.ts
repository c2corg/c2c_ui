// This module will add components available everywhere

import { type App, type Component, defineAsyncComponent } from 'vue';

import DocumentCard from '@/components/cards/DocumentCard.vue';
import InputDocument from '@/components/generics/inputs/InputDocument.vue';

// a file name in PascalCase, in kebab-case: components/generics/inputs/InputDate.vue => input-date
const componentName = (path: string) =>
  path
    .split('/')
    .slice(-1)[0]
    .replace('.vue', '')
    .replace(/([A-Z])/g, '-$1')
    .toLowerCase()
    .substring(1);

export default function install(app: App) {
  // add all components in /generics, but the form inputs
  Object.entries(
    import.meta.glob<Component>(['@/components/generics/**/*.vue', '!@/components/generics/inputs/**'], {
      eager: true,
      import: 'default',
    })
  ).forEach(([path, component]) => app.component(componentName(path), component));

  // the form inputs (edition forms, filters of the lists...), with the slider and the markdown editor, are loaded with
  // the first one shown: they are not needed by the first render of most pages
  Object.entries(
    import.meta.glob<Component>(
      ['@/components/generics/inputs/**/*.vue', '!@/components/generics/inputs/InputDocument.vue'],
      {
        import: 'default',
      }
    )
  ).forEach(([path, loader]) => app.component(componentName(path), defineAsyncComponent(loader)));
  // but the search box of the navigation bar, shown at once
  app.component(componentName('InputDocument.vue'), InputDocument);

  // other globals components
  app.component('DocumentCard', DocumentCard);
  // the map library is about half of the startup JS: loaded with the first map shown (#4876). Its template ref is null
  // until then
  app.component(
    'MapView',
    defineAsyncComponent(() => import('@/components/map/C2cMap.vue'))
  );
}
