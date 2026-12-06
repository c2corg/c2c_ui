// The hut games (GamesView.vue, SchussView.vue, BardaView.vue), phone layout only: fetched once online, so that the
// service worker keeps them (the files of the build are cached the first time they are used). Without a network,
// Favourites links to them
import { loadPixelFont } from '@/js/pixel-games/font';

export async function keepGamesOffline(): Promise<unknown> {
  await Promise.all([
    import('@/views/GamesView.vue'),
    import('@/views/SchussView.vue'),
    import('@/views/BardaView.vue'),
  ]);
  return loadPixelFont();
}
