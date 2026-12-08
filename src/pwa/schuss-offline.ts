// The Schuss game (SchussView.vue) for the hut, phone layout only: fetched once online, so that the service worker
// keeps it (the files of the build are cached the first time they are used), with its dictionary in the current
// language. Without a network, Favourites links to it
import { useLanguageStore } from '@/stores/language';

export function keepSchussOffline(): Promise<unknown> {
  return Promise.all([
    import('@/views/SchussView.vue').then((view) => view.loadSchussFont()),
    useLanguageStore().loadView('SchussView'),
  ]);
}
