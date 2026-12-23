// Build-time lists of the images that are picked at runtime by file name,
// e.g. the background of a map layer button. Every image of these folders is
// emitted by the build, and its public URL is looked up by file name.

const byFileName = (modules: Record<string, string>): Record<string, string> =>
  Object.fromEntries(Object.entries(modules).map(([path, url]) => [path.split('/').pop(), url]));

const folders: Record<string, Record<string, string>> = {
  'avalanche-problems': byFileName(
    import.meta.glob<string>('@/assets/img/avalanche-problems/*.png', { eager: true, import: 'default' })
  ),
  boxes: byFileName(import.meta.glob<string>('@/assets/img/boxes/*.svg', { eager: true, import: 'default' })),
  flags: byFileName(import.meta.glob<string>('@/assets/img/flags/*.svg', { eager: true, import: 'default' })),
  layers: byFileName(
    import.meta.glob<string>('@/assets/img/layers/*.{jpg,png,svg}', { eager: true, import: 'default' })
  ),
  tracking: byFileName(import.meta.glob<string>('@/assets/img/tracking/*.png', { eager: true, import: 'default' })),
  'yeti/layers': byFileName(
    import.meta.glob<string>('@/assets/img/yeti/layers/*.{jpg,png,svg}', { eager: true, import: 'default' })
  ),
  'yeti/legends': byFileName(
    import.meta.glob<string>('@/assets/img/yeti/legends/*.png', { eager: true, import: 'default' })
  ),
};

/**
 * Returns the public URL of `src/assets/img/<folder>/<fileName>`. Throws if the image does not exist, as a missing
 * module would.
 */
export function assetUrl(folder: string, fileName: string): string {
  const url = findAssetUrl(folder, fileName);
  if (url === undefined) {
    throw new Error(`Cannot find image '${folder}/${fileName}'`);
  }
  return url;
}

/** Like `assetUrl`, for an image that may not exist: undefined then */
export function findAssetUrl(folder: string, fileName: string): string | undefined {
  return folders[folder]?.[fileName];
}

// Banner images of the itinevert wizard, one is picked randomly
export const itinevertBanners: string[] = Object.values(
  import.meta.glob<string>('@/assets/img/itinevert/banner-img/*.{png,jpg,jpeg,webp,svg}', {
    eager: true,
    import: 'default',
  })
);
