import { createAssetLookup } from './helpers';

// Every image of src/assets/img/layers is emitted by the build, and its URL is looked up by file name
export const { assetUrl: layerUrl } = createAssetLookup(
  'layers',
  import.meta.glob<string>('@/assets/img/layers/*.{jpg,png,svg}', { eager: true, import: 'default' })
);
