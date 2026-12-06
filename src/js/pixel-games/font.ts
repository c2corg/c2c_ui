// The pixel font of the hut games (Schuss, Barda and their chooser): Press Start 2P, Latin subset, SIL Open Font
// License (src/assets/fonts/press-start-2p-OFL.txt). One file for all of them, loaded once, also by keepGamesOffline
// (src/pwa/games-offline.ts) so that the service worker keeps it
import fontUrl from '@/assets/fonts/press-start-2p-latin.woff2?url';

let fontLoading: Promise<unknown> | undefined;

export function loadPixelFont(): Promise<unknown> {
  fontLoading ??= (async () => {
    const font = new FontFace('Press Start 2P', `url(${fontUrl})`);
    document.fonts.add(font);
    return font.load();
  })().catch(() => undefined);
  return fontLoading;
}
