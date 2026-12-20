import { createAssetLookup } from './helpers';

// Every image of src/assets/img/flags is emitted by the build, and its URL is looked up by file name
export const { assetUrl: flagUrl } = createAssetLookup(
  'flags',
  import.meta.glob<string>('@/assets/img/flags/*.svg', { eager: true, import: 'default' })
);
