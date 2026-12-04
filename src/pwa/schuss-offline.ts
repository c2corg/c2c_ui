// The Schuss game (SchussView.vue) for the hut, phone layout only: fetched once online, so that the service worker
// keeps it (the files of the build are cached the first time they are used). Without a network, Favourites links to it
export function keepSchussOffline(): Promise<unknown> {
  return import('@/views/SchussView.vue').then((view) => view.loadSchussFont());
}
