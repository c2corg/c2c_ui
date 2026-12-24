// The automatic snow and weather stations of Météo-France whose charts (wind, temperature, snow depth) Météo-France
// publishes as images, as metaskirando showed them (Nivo.php). The codes are those of the images: Météo-France
// lists none, so each was found on the legacy page or https://api.ensg.eu/nivoses. The altitudes are those of the
// stations in the open data of Météo-France (meteo.data.gouv.fr).

export type SnowStationRegion =
  'northern-alps' | 'southern-alps' | 'pyrenees' | 'massif-central' | 'jura-vosges' | 'corsica';

export interface SnowStation {
  // the code of the images (5 letters)
  code: string;
  massif: string;
  name: string;
  altitude: number;
  region: SnowStationRegion;
  // the same station in the open data of Météo-France (NUM_POSTE), its code in GET /weather-stations of the API, when
  // the match is certain
  station?: string;
}

// Each `station` was matched on the title of the image, which gives the name and the altitude of the station as
// Météo-France writes them: the station of the open data of the same name and altitude. Where the two altitudes differ
// (Col Agnel, Maniccia, Puigmal, Sponde), the position of https://api.ensg.eu/nivoses confirms it, at less
// than 500 m. The Aiguillettes and Hospitalet beacons have none: the open data has no station where they are.

const IMAGES_URL = 'https://rwg.meteofrance.com/internet2018client/2.0/files/mountain/observations/';

// the chart of the last 7 days
export const weekChartUrl = (station: SnowStation) => `${IMAGES_URL}${station.code}S.gif`;

// the chart of the season
export const seasonChartUrl = (station: SnowStation) => `${IMAGES_URL}${station.code}.gif`;

// the id of a station of Météo-France in GET /weather-stations
export const weatherStationId = (station: SnowStation) => station.station && `meteofrance:${station.station}`;

// the station with Météo-France charts that a weather station is, if any
export const gifStationOf = (id: string) => snowStations.find((station) => weatherStationId(station) === id);

export const snowStationRegions: SnowStationRegion[] = [
  'northern-alps',
  'southern-alps',
  'pyrenees',
  'massif-central',
  'jura-vosges',
  'corsica',
];

// the stations of a massif follow each other. Massifs from north to south (west to east in the Pyrenees); those of the
// Northern Alps zigzag from the Chablais to the Oisans, so that neighbouring massifs stay close
export const snowStations: SnowStation[] = [
  {
    code: 'PLENE',
    massif: 'Chablais',
    name: 'Le Pleney',
    altitude: 1515,
    station: '74191003',
    region: 'northern-alps',
  },
  {
    code: 'GDBOR',
    massif: 'Aravis',
    name: 'Le Grand-Bornand',
    altitude: 1430,
    station: '74136005',
    region: 'northern-alps',
  },
  {
    code: 'AIGRG',
    massif: 'Aiguilles Rouges',
    name: 'Aiguilles Rouges',
    altitude: 2365,
    station: '74056405',
    region: 'northern-alps',
  },
  {
    code: 'LTOUR',
    massif: 'Mont-Blanc',
    name: 'Le Tour',
    altitude: 1500,
    station: '74056005',
    region: 'northern-alps',
  },
  {
    code: 'CHAMO',
    massif: 'Mont-Blanc',
    name: 'Chamonix',
    altitude: 1042,
    station: '74056001',
    region: 'northern-alps',
  },
  {
    code: 'COUVE',
    massif: 'Mont-Blanc',
    name: 'Refuge du Couvercle',
    altitude: 2758,
    station: '74056421',
    region: 'northern-alps',
  },
  {
    code: 'SAISI',
    massif: 'Beaufortain',
    name: 'Col des Saisies',
    altitude: 1614,
    station: '73132003',
    region: 'northern-alps',
  },
  {
    code: 'PAREI',
    massif: 'Beaufortain',
    name: 'Grande Parei (Côte d’Aime)',
    altitude: 2260,
    station: '73093001',
    region: 'northern-alps',
  },
  {
    code: 'ALLAN',
    massif: 'Bauges',
    name: 'Allant (plan de la Limace)',
    altitude: 1684,
    station: '73139401',
    region: 'northern-alps',
  },
  {
    code: 'STHIL',
    massif: 'Chartreuse',
    name: 'Saint-Hilaire du Touvet',
    altitude: 1756,
    station: '38395403',
    region: 'northern-alps',
  },
  {
    code: 'COLPO',
    massif: 'Chartreuse',
    name: 'Col de Porte',
    altitude: 1325,
    station: '38472403',
    region: 'northern-alps',
  },
  {
    code: 'BELLE',
    massif: 'Vanoise',
    name: 'Bellecôte (La Plagne)',
    altitude: 2992,
    station: '73071403',
    region: 'northern-alps',
  },
  {
    code: 'CHEVR',
    massif: 'Haute-Tarentaise',
    name: 'Le Chevril',
    altitude: 2559,
    station: '73296406',
    region: 'northern-alps',
  },
  {
    code: 'ISERE',
    massif: 'Haute-Tarentaise',
    name: 'Val d’Isère',
    altitude: 1850,
    station: '73304005',
    region: 'northern-alps',
  },
  {
    code: 'BONNE',
    massif: 'Haute-Maurienne',
    name: 'Bonneval-sur-Arc',
    altitude: 2741,
    station: '73040402',
    region: 'northern-alps',
  },
  {
    code: 'ROCHI',
    massif: 'Thabor',
    name: 'Les Rochilles',
    altitude: 2444,
    station: '73306401',
    region: 'northern-alps',
  },
  {
    code: 'GALIB',
    massif: 'Galibier',
    name: 'Galibier (Roche Noire)',
    altitude: 2559,
    station: '05079402',
    region: 'northern-alps',
  },
  {
    code: 'DHUEZ',
    massif: 'Grandes-Rousses',
    name: 'Alpe d’Huez',
    altitude: 1860,
    station: '38191002',
    region: 'northern-alps',
  },
  {
    code: 'AIGLE',
    massif: 'Belledonne',
    name: 'Aigleton (Plat du Pin)',
    altitude: 2240,
    station: '38005402',
    region: 'northern-alps',
  },
  {
    code: 'CHAMR',
    massif: 'Belledonne',
    name: 'Chamrousse',
    altitude: 1730,
    station: '38567002',
    region: 'northern-alps',
  },
  {
    code: 'VILLA',
    massif: 'Vercors',
    name: 'Villard-de-Lans',
    altitude: 1027,
    station: '38548001',
    region: 'northern-alps',
  },
  { code: 'LEGUA', massif: 'Vercors', name: 'Le Gua', altitude: 1646, station: '38187400', region: 'northern-alps' },
  {
    code: 'MEIJE',
    massif: 'Oisans',
    name: 'La Meije (glacier du Vallon)',
    altitude: 3093,
    station: '05063402',
    region: 'northern-alps',
  },
  {
    code: 'ECRIN',
    massif: 'Oisans',
    name: 'Les Écrins (glacier de Bonnepierre)',
    altitude: 2970,
    station: '38375402',
    region: 'northern-alps',
  },
  {
    code: 'ORCIE',
    massif: 'Champsaur',
    name: 'Orcières',
    altitude: 2280,
    station: '05096404',
    region: 'southern-alps',
  },
  { code: 'AGNEL', massif: 'Queyras', name: 'Col Agnel', altitude: 2627, station: '05077402', region: 'southern-alps' },
  {
    code: 'PARPA',
    massif: 'Parpaillon',
    name: 'Col du Parpaillon',
    altitude: 2545,
    station: '05044400',
    region: 'southern-alps',
  },
  { code: 'RESTE', massif: 'Ubaye', name: 'Restefond', altitude: 2550, station: '04096401', region: 'southern-alps' },
  {
    code: 'MILLE',
    massif: 'Mercantour',
    name: 'Lac des Millefonts',
    altitude: 2430,
    station: '06153400',
    region: 'southern-alps',
  },
  { code: 'SOUMC', massif: 'Aspe-Ossau', name: 'Soum Couy', altitude: 2142, station: '64330400', region: 'pyrenees' },
  {
    code: 'LARDI',
    massif: 'Haute-Bigorre',
    name: 'Lac d’Ardiden',
    altitude: 2445,
    station: '65413400',
    region: 'pyrenees',
  },
  { code: 'AIGTE', massif: 'Aure-Louron', name: 'Aiguillettes (tunnel de Bielsa)', altitude: 2120, region: 'pyrenees' },
  {
    code: 'LOUDE',
    massif: 'Aure-Louron',
    name: 'Loudenvielle',
    altitude: 1587,
    station: '65283001',
    region: 'pyrenees',
  },
  { code: 'PAULA', massif: 'Couserans', name: 'Port d’Aula', altitude: 2140, station: '09285400', region: 'pyrenees' },
  { code: 'ASTON', massif: 'Haute-Ariège', name: 'Aston', altitude: 1781, station: '09024004', region: 'pyrenees' },
  { code: 'HOSPI', massif: 'Haute-Ariège', name: 'L’Hospitalet', altitude: 2293, region: 'pyrenees' },
  {
    code: 'TARGA',
    massif: 'Cerdagne-Canigou',
    name: 'Targasonne',
    altitude: 1600,
    station: '66202001',
    region: 'pyrenees',
  },
  {
    code: 'PUIGN',
    massif: 'Cerdagne-Canigou',
    name: 'Puigmal',
    altitude: 2461,
    station: '66067402',
    region: 'pyrenees',
  },
  {
    code: 'CANIG',
    massif: 'Cerdagne-Canigou',
    name: 'Canigou',
    altitude: 2160,
    station: '66204400',
    region: 'pyrenees',
  },
  {
    code: 'ANTHE',
    massif: 'Forez',
    name: 'Saint-Anthème',
    altitude: 1263,
    station: '63319002',
    region: 'massif-central',
  },
  { code: 'BESSE', massif: 'Sancy', name: 'Superbesse', altitude: 1287, station: '63038002', region: 'massif-central' },
  {
    code: 'PBOUC',
    massif: 'Cantal',
    name: 'Prat de Bouc',
    altitude: 1405,
    station: '15025001',
    region: 'massif-central',
  },
  { code: 'MARKS', massif: 'Vosges', name: 'Markstein', altitude: 1184, station: '68247003', region: 'jura-vosges' },
  {
    code: 'ROCHE',
    massif: 'Haut-Doubs',
    name: 'Rochejean',
    altitude: 1222,
    station: '25494001',
    region: 'jura-vosges',
  },
  { code: 'PESSE', massif: 'Haut-Jura', name: 'La Pesse', altitude: 1133, station: '39413001', region: 'jura-vosges' },
  { code: 'SPOND', massif: 'Cinto-Rotondo', name: 'Sponde', altitude: 1971, station: '20007402', region: 'corsica' },
  { code: 'MANIC', massif: 'Cinto-Rotondo', name: 'Maniccia', altitude: 2379, station: '20341400', region: 'corsica' },
];
