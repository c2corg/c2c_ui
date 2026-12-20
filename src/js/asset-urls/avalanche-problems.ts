import { createAssetLookup } from './helpers';

// Every image of src/assets/img/avalanche-problems is emitted by the build, and its URL is looked up by file name
export const { findAssetUrl: findAvalancheProblemUrl } = createAssetLookup(
  'avalanche-problems',
  import.meta.glob<string>('@/assets/img/avalanche-problems/*.png', { eager: true, import: 'default' })
);
