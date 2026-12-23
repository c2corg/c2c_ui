// What a sensitive area means for the people who go there, in plain words: one piece of advice per kind of area, and
// what each regulation of Biodiv'Sports is for (its official name says what, not why). Each text is a $gettext call, for
// the extraction of the messages.
import type { BiodivKind, BiodivRule } from './biodiv-areas';

import utils from '@/js/utils';

type Gettext = (message: string) => string;

// the kinds whose rules are the law: the others are advice, unless the area comes with rules
const REGULATED_KINDS: readonly string[] = ['nature-reserve', 'biotope-order', 'hunting-reserve'];

export const isRegulatedArea = (kind: string, rules: BiodivRule[]) => REGULATED_KINDS.includes(kind) || !!rules.length;

const kindAdvices = ($gettext: Gettext): Record<BiodivKind, string> => ({
  'nature-reserve': $gettext('A nature reserve: its rules are the law. Stay on the paths and leave nothing behind.'),
  'biotope-order': $gettext('A species or its habitat is protected by law here: the rules of the area are compulsory.'),
  'quiet-zone': $gettext('Wildlife rests here, above all in winter: keep to the marked tracks and keep it quiet.'),
  'hunting-reserve': $gettext('Wildlife is protected or studied here: stay on the paths and keep dogs on a lead.'),
  grouse: $gettext(
    'Grouse spend the winter in the snow on their last reserves, and each flight costs them dearly: keep to the existing tracks and avoid the edges of the forest.'
  ),
  'birds-of-prey': $gettext(
    'Birds nest in these cliffs: do not climb the routes closed during nesting, and stay quiet at the foot of the cliff.'
  ),
  mammals: $gettext('Ibex, chamois or bats rest here: keep your distance, never chase them, and keep dogs on a lead.'),
  other: $gettext('Wildlife is sensitive here: stay on the paths, keep quiet and keep your distance.'),
});

export function kindAdvice(kind: string, $gettext: Gettext): string {
  const advices = kindAdvices($gettext);
  return advices[kind as BiodivKind] ?? advices.other;
}

// the advice for an area, to a pilot when it is an area for flights on the page of a flight: the paths mean nothing in
// the air
export const areaAdvice = (area: { kind: string; aerial?: boolean }, $gettext: Gettext): string =>
  area.aerial
    ? $gettext(
        'A wing overhead scares birds off their nests: fly over the area above the height it sets, and do not fly low along its cliffs.'
      )
    : kindAdvice(area.kind, $gettext);

// why a regulation exists, shown over its pictogram; the regulations not listed show their official name
const ruleTips = ($gettext: Gettext): Record<string, string | undefined> => ({
  'DOGS-LEASH': $gettext(
    'Dogs on a lead: even a friendly dog frightens wildlife, which flees and wastes its strength.'
  ),
  'DOGS-FORBIDDEN': $gettext('No dogs, even on a lead: their smell alone keeps wildlife away.'),
  'NOISE-FORBIDDEN': $gettext('Keep it quiet: noise scares animals off their nests and resting places.'),
  'OUTOFTRAIL-FORBIDDEN': $gettext('Stay on the paths: wildlife gets used to people where they always pass.'),
  'PEDESTRIAN-REGULATED': $gettext('Access on foot is limited here: check where and when you can go.'),
  'PEDESTRIAN-FORBIDDEN': $gettext('No access on foot: the area is left to wildlife.'),
  'BIVOUAC-REGULATED': $gettext(
    'Bivouac only where and when it is allowed: one night for you, a whole night of stress for wildlife.'
  ),
  'BIVOUAC-FORBIDDEN': $gettext('No bivouac: animals come out at dusk and at night.'),
  'CAMPING-FORBIDDEN': $gettext('No camping: tents stay, and so does the disturbance.'),
  'FIRE-FORBIDDEN': $gettext('No fire: a spark is enough to burn the hillside.'),
  'WASTE-FORBIDDEN': $gettext('Take all your waste back down, even peels: they do not belong here.'),
  'PICKING-FORBIDDEN': $gettext('Leave flowers, plants and stones where they are: look, take pictures.'),
  'PICKING-FAUNA-FORBIDDEN': $gettext('Do not take any animal, even an insect.'),
  'PICKING-MINERALS-FORBIDDEN': $gettext('Leave the stones and crystals in place.'),
  'FEEDINGWILDLIFE-FORBIDDEN': $gettext('Do not feed wildlife: it makes animals ill and dependent.'),
  'DRONE-FORBIDDEN': $gettext('No drone: birds take it for a predator.'),
  'PARAGLIDING-FORBIDDEN': $gettext('No paragliding: a wing overhead scares birds off their nests.'),
  'HANGGLIDER-FORBIDDEN': $gettext('No hang-gliding: a wing overhead scares birds off their nests.'),
  'CLIMBING-REGULATED': $gettext('Climbing is limited here: some routes close while birds nest.'),
  'BOLTING-FORBIDDEN': $gettext('Do not bolt new routes: the cliff is left to the birds.'),
  'SKIING-REGULATED': $gettext('Skiing is limited here: follow the recommended tracks.'),
  'SKI-TOURING-FORBIDDEN': $gettext('No ski touring here: wildlife spends the winter in this area.'),
  'CARS-FORBIDDEN': $gettext('No motor vehicles: leave the car below.'),
  'MOTOS-FORBIDDEN': $gettext('No motorbikes.'),
  'SMOKING-FORBIDDEN': $gettext('No smoking: fire risk.'),
  'CHASE-FORBIDDEN': $gettext('No hunting.'),
});

export const ruleTip = (rule: BiodivRule, $gettext: Gettext) => ruleTips($gettext)[rule.code];

// the pictogram of a regulation, or null: some have none ("NONE.svg")
export const rulePictogram = (rule: BiodivRule) =>
  rule.pictogram && !/\/NONE\.svg$/i.test(rule.pictogram) ? rule.pictogram : null;

// the icon of a regulation without pictogram (NONE.svg: the flights, climbing, skiing regulated), drawn as the
// pictograms are: a yellow sign on a green square; a helicopter for the motorized flights, a plane for the others
export function ruleFallbackIcon(rule: BiodivRule): string {
  if (/^MOTORIZED-AIRCRAFT/.test(rule.code)) {
    return 'helicopter';
  }
  if (/AIRCRAFT|PARAGLIDING|HANGGLIDER|DRONE/.test(rule.code)) {
    return 'plane';
  }
  if (/SKI/.test(rule.code)) {
    return 'person-skiing';
  }
  if (/CLIMBING|BOLTING/.test(rule.code)) {
    return 'mountain';
  }
  return 'info';
}

// the description of an area as paragraphs of text: Biodiv'Sports gives HTML, with <br /> and entities. The text of
// each paragraph, as the browser parses it, drops the tags and decodes the entities
export const descriptionParagraphs = (html: string | null | undefined): string[] =>
  (html ?? '')
    .split(/<br ?\/?>/)
    .map((paragraph) => (utils.decodeHtmlEntities(paragraph) ?? '').trim())
    .filter(Boolean);
