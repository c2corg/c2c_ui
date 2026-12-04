// The emojis offered by the editor: the API renders them from their :name: (c2corg_api/markdown/emojis.py), with
// the emojione database for the smileys and its own icons for the activities. The full list is much longer: any
// emojione :name: can be typed

// emojione name → its unicode code point, to show the emoji in the picker
export const smileys: Record<string, string> = {
  smile: '1f604',
  grin: '1f601',
  joy: '1f602',
  sweat_smile: '1f605',
  wink: '1f609',
  blush: '1f60a',
  sunglasses: '1f60e',
  thinking: '1f914',
  tired_face: '1f62b',
  fearful: '1f628',
  scream: '1f631',
  cry: '1f622',
  rage: '1f621',
  thumbsup: '1f44d',
  thumbsdown: '1f44e',
  clap: '1f44f',
  muscle: '1f4aa',
  heart: '2764',
  sunny: '2600',
  partly_sunny: '26c5',
  cloud: '2601',
  cloud_rain: '1f327',
  snowflake: '2744',
  zap: '26a1',
  warning: '26a0',
  mountain_snow: '1f3d4',
  camping: '1f3d5',
  checkered_flag: '1f3c1',
  beers: '1f37b',
};

// the activities the API has an icon for (c2c_activities.py): the same names as the activities
export const activities = [
  'skitouring',
  'snow_ice_mixed',
  'mountain_climbing',
  'rock_climbing',
  'ice_climbing',
  'hiking',
  'snowshoeing',
  'paragliding',
  'mountain_biking',
  'via_ferrata',
  'slacklining',
];

export const toCharacter = (codePoint: string) => String.fromCodePoint(parseInt(codePoint, 16));
