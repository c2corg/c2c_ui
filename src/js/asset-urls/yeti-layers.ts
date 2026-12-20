import { createAssetLookup } from './helpers';

// Every image of src/assets/img/yeti/layers is emitted by the build, and its URL is looked up by file name
export const { assetUrl: yetiLayerUrl } = createAssetLookup(
  'yeti/layers',
  import.meta.glob<string>('@/assets/img/yeti/layers/*.{jpg,png,svg}', { eager: true, import: 'default' })
);
