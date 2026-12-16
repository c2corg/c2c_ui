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

// The kinds of areas, each with its colour on the map and its label (a msgid). Biodiv'Sports has no field for it: the
// species of an area (species_id) are hundreds of local entries, some of them regulatory areas. So the kind is read in
// the name of the area, in French, English and Italian (the languages asked to Biodiv'Sports), the first that matches.
// The regulatory areas come first: "APPB Faucon pèlerin et Hibou grand-duc" is an order of protection.
export const BIODIV_KINDS = [
  {
    kind: 'nature-reserve',
    label: 'Nature reserve',
    color: 'rgb(205, 45, 45)',
    pattern: /reserve naturelle|nature reserve|riserva naturale|\brn[nr]\b/,
  },
  {
    kind: 'biotope-order',
    label: 'Biotope protection order',
    color: 'rgb(40, 110, 220)',
    pattern: /\bap(p)?(b|hn)\b|\baipb\b|biotope|biotopo|habitats naturels/,
  },
  {
    kind: 'quiet-zone',
    label: 'Wildlife quiet zone',
    color: 'rgb(0, 160, 160)',
    pattern: /quietude|quiet zone|zona di quiete|zone de refuge|rando silencieuse/,
  },
  {
    kind: 'hunting-reserve',
    label: 'Hunting reserve or research area',
    color: 'rgb(150, 75, 0)',
    pattern: /reserve (nationale )?de chasse|hunting|riserva di caccia|zone de recherche|research area/,
  },
  {
    kind: 'grouse',
    label: 'Grouse and ptarmigan',
    color: 'rgb(150, 90, 200)',
    pattern: /tetras|grouse|gallo cedrone|fagiano di monte|lagopede|ptarmigan|pernice bianca|gelinotte|francolino/,
  },
  {
    kind: 'birds-of-prey',
    label: 'Birds of prey and cliff birds',
    color: 'rgb(225, 80, 155)',
    pattern:
      /rapace|rapaci|raptor|bird of prey|birds of prey|rupestre|rupicol|cliff nesting|cliff bird|uccelli di roccia|aigle|eagle|aquila|gypaete|vulture|gipeto|faucon|falcon|falco|vautour|grifone|grand-duc|gufo|circaete|balbuzard|osprey|corbeau|raven|crave|chough|chouette|owl/,
  },
  {
    kind: 'mammals',
    label: 'Ibex, chamois and bats',
    color: 'rgb(240, 140, 30)',
    pattern: /bouquetin|ibex|stambecco|chamois|camoscio|chauve|bat\b|bats\b|pipistrell|chirotteri/,
  },
] as const;

export type BiodivKind = (typeof BIODIV_KINDS)[number]['kind'] | 'other';

export const OTHER_KIND = { kind: 'other', label: 'Other sensitive area', color: 'rgb(251, 201, 0)' } as const;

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
