import { createAssetLookup } from './helpers';

// Every image of src/assets/img/tracking is emitted by the build, and its URL is looked up by file name
export const { assetUrl: trackingUrl } = createAssetLookup(
  'tracking',
  import.meta.glob<string>('@/assets/img/tracking/*.png', { eager: true, import: 'default' })
);
