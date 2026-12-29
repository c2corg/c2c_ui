// The sensitive areas of Biodiv'Sports (https://biodiv-sports.fr/api/v2/sensitivearea/): their kind, and what concerns
// flying

// a regulation of an area
export type BiodivRule = {
  code: string;
  // null when Biodiv'Sports has no translation in the language asked (in English or Italian, for some areas)
  name: string | null;
  pictogram?: string;
  description?: string;
};

// The header of the card of a sensitive area (Biodiv'Sports or Swiss): the name of the layer that shows it, in the
// singular, as the headers of the cards of the stations. It is the message of the former window of the area without its
// colon, so that it is translated as soon as it is shown ("Zone sensible"); a message of its own would be English until
// Transifex brings its translations
export const sensitiveAreaHeader = ($gettext: (message: string) => string) =>
  $gettext('Sensitive area:').replace(/\s*:\s*$/, '');

// the id of the practice "Aerial" (https://biodiv-sports.fr/api/v2/sportpractice/)
export const AERIAL_PRACTICE = 3;

// the codes of the regulations about flying: PARAGLIDING-FORBIDDEN, HANGGLIDER-FORBIDDEN, DRONE-FORBIDDEN,
// NON-MOTORIZED-AIRCRAFT-REGULATED, MOTORIZED-AIRCRAFT-REGULATED...
const AERIAL_RULE = /AIRCRAFT|PARAGLIDING|HANGGLIDER|DRONE/;

export const isAerialArea = (practices: number[] | undefined) => !!practices?.includes(AERIAL_PRACTICE);

export const isAerialRule = (rule: BiodivRule) => AERIAL_RULE.test(rule.code);

// the name of a regulation, or else its code made readable: "MOTORIZED-AIRCRAFT-REGULATED" gives "Motorized aircraft
// regulated"
export function biodivRuleName(rule: BiodivRule): string {
  if (rule.name) {
    return rule.name;
  }
  const words = rule.code.toLowerCase().replace(/[-_]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// The kinds of areas, each with its label (a msgid), told in the card of an area: the map draws their status.
// Biodiv'Sports has no field for it: the species of an area (species_id) are hundreds of local entries, some of them
// regulatory areas. So the kind is read in the name of the area, in French, English and Italian (the languages asked to Biodiv'Sports), the first that matches.
// The regulatory areas come first: "APPB Faucon pèlerin et Hibou grand-duc" is an order of protection.
export const BIODIV_KINDS = [
  {
    kind: 'nature-reserve',
    label: 'Nature reserve',
    pattern: /reserve naturelle|nature reserve|riserva naturale|\brn[nr]\b/,
  },
  {
    kind: 'biotope-order',
    label: 'Biotope protection order',
    pattern: /\bap(p)?(b|hn)\b|\baipb\b|biotope|biotopo|habitats naturels/,
  },
  {
    kind: 'quiet-zone',
    label: 'Wildlife quiet zone',
    pattern: /quietude|quiet zone|zona di quiete|zone de refuge|rando silencieuse/,
  },
  {
    kind: 'hunting-reserve',
    label: 'Hunting reserve or research area',
    pattern: /reserve (nationale )?de chasse|hunting|riserva di caccia|zone de recherche|research area/,
  },
  {
    kind: 'grouse',
    label: 'Grouse and ptarmigan',
    pattern: /tetras|grouse|gallo cedrone|fagiano di monte|lagopede|ptarmigan|pernice bianca|gelinotte|francolino/,
  },
  {
    kind: 'birds-of-prey',
    label: 'Birds of prey and cliff birds',
    pattern:
      /rapace|rapaci|raptor|bird of prey|birds of prey|rupestre|rupicol|cliff nesting|cliff bird|uccelli di roccia|aigle|eagle|aquila|gypaete|vulture|gipeto|faucon|falcon|falco|vautour|grifone|grand-duc|gufo|circaete|balbuzard|osprey|corbeau|raven|crave|chough|chouette|owl/,
  },
  {
    kind: 'mammals',
    label: 'Ibex, chamois and bats',
    pattern: /bouquetin|ibex|stambecco|chamois|camoscio|chauve|bat\b|bats\b|pipistrell|chirotteri/,
  },
] as const;

export type BiodivKind = (typeof BIODIV_KINDS)[number]['kind'] | 'other';

export const OTHER_KIND = { kind: 'other', label: 'Other sensitive area' } as const;

// lower case, without accents: "Réserve" and "reserve" alike
const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

export function biodivKind(name: string | undefined): BiodivKind {
  const normalized = normalize(name ?? '');
  return BIODIV_KINDS.find(({ pattern }) => pattern.test(normalized))?.kind ?? 'other';
}

export const biodivKindOf = (kind: string | undefined) =>
  BIODIV_KINDS.find((candidate) => candidate.kind === kind) ?? OTHER_KIND;

// A large area: the nature reserve of the Hauts de Chartreuse (44 km²), the heart of a park... Around Grenoble, the
// half of the areas are under 0.3 km², two over 10 km². Their fill, as that of the small ones, would cover the whole
// massif and the small areas over it: it is lighter, as on cartes.gouv.fr, and their outline tells where they are
export const LARGE_AREA_KM2 = 10;

// the area of a polygon or multipolygon in degrees (WGS 84), in km²: the shoelace formula on the degrees made
// kilometres at the latitude of each ring, close enough for an area of a few km² to some hundreds; the holes are taken off
export function geometryAreaKm2(geometry: { type: string; coordinates?: unknown } | null | undefined): number {
  if (!geometry) return 0;
  const polygons =
    geometry.type === 'Polygon'
      ? [geometry.coordinates as number[][][]]
      : geometry.type === 'MultiPolygon'
        ? (geometry.coordinates as number[][][][])
        : [];
  const KM_PER_DEGREE = 111.32;
  const ringArea = (ring: number[][]) => {
    if (ring.length < 3) return 0;
    const latitude = (ring.reduce((sum, [, lat]) => sum + lat, 0) / ring.length) * (Math.PI / 180);
    let sum = 0;
    ring.forEach(([x1, y1], i) => {
      const [x2, y2] = ring[(i + 1) % ring.length];
      sum += x1 * y2 - x2 * y1;
    });
    return (Math.abs(sum) / 2) * KM_PER_DEGREE ** 2 * Math.cos(latitude);
  };
  return polygons.reduce(
    (total, [outer, ...holes]) =>
      total + (outer ? ringArea(outer) : 0) - holes.reduce((sum, hole) => sum + ringArea(hole), 0),
    0
  );
}

export const isLargeArea = (geometry: Parameters<typeof geometryAreaKm2>[0]) =>
  geometryAreaKm2(geometry) > LARGE_AREA_KM2;

// The two statuses of an area, in the colours of the Swiss federal map of the wildlife tranquillity zones (swisstopo),
// so that both sides of the border look the same: red, a regulation (a nature reserve, an order of protection...: what
// is forbidden or regulated there is binding); yellow, a sensitive area, which binds no one (that of a species;
// "concertée", agreed with the local stakeholders, for Biodiv'Sports)
export const BIODIV_STATUSES = {
  regulated: { label: 'Regulated area', color: 'rgb(251, 52, 24)' },
  recommended: { label: 'Sensitive area', color: 'rgb(251, 201, 0)' },
} as const;

export type BiodivStatus = keyof typeof BIODIV_STATUSES;

// the outline of the areas, as on the Swiss map
export const PROTECTION_OUTLINE_COLOR = 'rgb(128, 42, 66)';

const REGULATORY_KINDS: readonly string[] = ['nature-reserve', 'biotope-order', 'hunting-reserve'];

// Biodiv'Sports gives the regulations (rules) of the regulatory areas only: nature reserves, orders of protection,
// hunting reserves, a natural area of a department (ENS) under an order. The kind read in the name stands for an area
// without them; an ENS without them binds no one: a recommendation
export function biodivStatus(kind: string | undefined, rules: BiodivRule[] | undefined): BiodivStatus {
  return rules?.length || (kind && REGULATORY_KINDS.includes(kind)) ? 'regulated' : 'recommended';
}

// the status of an area as the map keeps it (its biodivData), told again from its kind and rules if it has none
export function biodivStatusOf(data: { status?: unknown; kind?: unknown; rules?: unknown }) {
  if (data.status === 'regulated' || data.status === 'recommended') return BIODIV_STATUSES[data.status];
  return BIODIV_STATUSES[biodivStatus(data.kind as string | undefined, data.rules as BiodivRule[] | undefined)];
}
