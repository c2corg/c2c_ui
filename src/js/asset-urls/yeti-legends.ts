import { createAssetLookup } from './helpers';

// Every image of src/assets/img/yeti/legends is emitted by the build, and its URL is looked up by file name
export const { assetUrl: yetiLegendUrl } = createAssetLookup(
  'yeti/legends',
  import.meta.glob<string>('@/assets/img/yeti/legends/*.png', { eager: true, import: 'default' })
);
