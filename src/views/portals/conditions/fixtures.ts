// The answers of the API the specs of the page of the conditions read
import type {
  AvalancheDanger,
  AvalancheDangerDay,
  AvalancheRegion,
  AvalancheSnow,
} from '@/js/apis/avalanche-bulletin-service';

export const region = (id: string, name: string, extra: Partial<AvalancheRegion> = {}): AvalancheRegion => ({
  id,
  name,
  country: id.slice(0, 2),
  center: [6, 45],
  bbox: [5.5, 44.5, 6.5, 45.5],
  service: { id: id.slice(0, 2), name: 'Service', url: 'https://example.org', coverage: 'bulletin' },
  hasPdf: id.startsWith('FR-'),
  ...extra,
});

export const dangerDay = (
  id: string,
  max: number | null,
  danger: Partial<AvalancheDanger> = {},
  date = '2026-12-23'
): AvalancheDangerDay => ({
  region: id,
  date,
  danger: {
    max,
    low: max,
    high: max,
    elevationBound: null,
    bands: [],
    trend: 'steady',
    problems: ['wind_slab'],
    aspects: ['N'],
    validEnd: '2026-12-23T16:00:00+00:00',
    groupId: null,
    ...danger,
  },
});

// new snow at 1800 m, as Météo-France gives it
export const newSnowOf = (min: number, max: number, forecast = false): AvalancheSnow => ({
  new: [{ elevation: 1800, min, max, forecast }],
  depth: [],
  limit: null,
});
