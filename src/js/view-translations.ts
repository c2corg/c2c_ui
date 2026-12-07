// A view of the router with its translations: the messages only its page uses are in a dictionary of their own
// (src/js/translations.ts), requested with the chunk of the view. The navigation waits for both, the dictionary at
// most a few seconds, as the first render (main.ts): the page then renders untranslated, then translated.
// The id is the path of the view under src/views, without .vue: the build finds the chunks of the view with it
// (tools/vite-plugin-translations.ts), and fails if there is no such view.
import type { RouteComponent } from 'vue-router';

import { useLanguageStore } from '@/stores/language';

const WAIT = 3000;

export function translatedView<T extends RouteComponent>(
  view: string,
  load: () => Promise<T | { default: T }>
): () => Promise<T | { default: T }> {
  return () => {
    const translations = Promise.race([
      useLanguageStore()
        .loadView(view)
        .catch((error: unknown) => console.error(error)),
      new Promise((resolve) => setTimeout(resolve, WAIT)),
    ]);
    return Promise.all([load(), translations]).then(([component]) => component);
  };
}
