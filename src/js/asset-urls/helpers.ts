// Shared by the modules of this folder, one per image folder of src/assets/img: each one globs its own folder, so that
// a page only loads the images it shows (the build inlines the small ones as base64, which weighs on the chunk).
// Do not gather the globs in one module: whoever imports it would load them all.

/** Maps the modules of an `import.meta.glob` to their public URLs, by file name */
export const byFileName = (modules: Record<string, string>): Record<string, string> =>
  Object.fromEntries(Object.entries(modules).map(([path, url]) => [path.split('/').pop(), url]));

/**
 * The lookups of the images of `src/assets/img/<folder>`: `assetUrl` throws if the image does not exist, as a missing
 * module would, `findAssetUrl` returns undefined.
 */
export function createAssetLookup(folder: string, modules: Record<string, string>) {
  const urls = byFileName(modules);
  const findAssetUrl = (fileName: string): string | undefined => urls[fileName];
  const assetUrl = (fileName: string): string => {
    const url = findAssetUrl(fileName);
    if (url === undefined) {
      throw new Error(`Cannot find image '${folder}/${fileName}'`);
    }
    return url;
  };
  return { assetUrl, findAssetUrl };
}
