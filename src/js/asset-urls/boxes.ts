import { createAssetLookup } from './helpers';

// Every image of src/assets/img/boxes is emitted by the build, and its URL is looked up by file name
export const { assetUrl: boxUrl } = createAssetLookup(
  'boxes',
  import.meta.glob<string>('@/assets/img/boxes/*.svg', { eager: true, import: 'default' })
);
