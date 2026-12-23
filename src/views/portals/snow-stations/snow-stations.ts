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
}

const IMAGES_URL = 'https://rwg.meteofrance.com/internet2018client/2.0/files/mountain/observations/';

// the chart of the last 7 days
export const weekChartUrl = (station: SnowStation) => `${IMAGES_URL}${station.code}S.gif`;

// the chart of the season
export const seasonChartUrl = (station: SnowStation) => `${IMAGES_URL}${station.code}.gif`;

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
  { code: 'PLENE', massif: 'Chablais', name: 'Le Pleney', altitude: 1515, region: 'northern-alps' },
  { code: 'GDBOR', massif: 'Aravis', name: 'Le Grand-Bornand', altitude: 1430, region: 'northern-alps' },
  { code: 'AIGRG', massif: 'Aiguilles Rouges', name: 'Aiguilles Rouges', altitude: 2365, region: 'northern-alps' },
  { code: 'LTOUR', massif: 'Mont-Blanc', name: 'Le Tour', altitude: 1500, region: 'northern-alps' },
  { code: 'CHAMO', massif: 'Mont-Blanc', name: 'Chamonix', altitude: 1042, region: 'northern-alps' },
  { code: 'COUVE', massif: 'Mont-Blanc', name: 'Refuge du Couvercle', altitude: 2758, region: 'northern-alps' },
  { code: 'SAISI', massif: 'Beaufortain', name: 'Col des Saisies', altitude: 1614, region: 'northern-alps' },
  { code: 'PAREI', massif: 'Beaufortain', name: 'Grande Parei (Côte d’Aime)', altitude: 2260, region: 'northern-alps' },
  { code: 'ALLAN', massif: 'Bauges', name: 'Allant (plan de la Limace)', altitude: 1684, region: 'northern-alps' },
  { code: 'STHIL', massif: 'Chartreuse', name: 'Saint-Hilaire du Touvet', altitude: 1756, region: 'northern-alps' },
  { code: 'COLPO', massif: 'Chartreuse', name: 'Col de Porte', altitude: 1325, region: 'northern-alps' },
  { code: 'BELLE', massif: 'Vanoise', name: 'Bellecôte (La Plagne)', altitude: 2992, region: 'northern-alps' },
  { code: 'CHEVR', massif: 'Haute-Tarentaise', name: 'Le Chevril', altitude: 2559, region: 'northern-alps' },
  { code: 'ISERE', massif: 'Haute-Tarentaise', name: 'Val d’Isère', altitude: 1850, region: 'northern-alps' },
  { code: 'BONNE', massif: 'Haute-Maurienne', name: 'Bonneval-sur-Arc', altitude: 2741, region: 'northern-alps' },
  { code: 'ROCHI', massif: 'Thabor', name: 'Les Rochilles', altitude: 2444, region: 'northern-alps' },
  { code: 'GALIB', massif: 'Galibier', name: 'Galibier (Roche Noire)', altitude: 2559, region: 'northern-alps' },
  { code: 'DHUEZ', massif: 'Grandes-Rousses', name: 'Alpe d’Huez', altitude: 1860, region: 'northern-alps' },
  { code: 'AIGLE', massif: 'Belledonne', name: 'Aigleton (Plat du Pin)', altitude: 2240, region: 'northern-alps' },
  { code: 'CHAMR', massif: 'Belledonne', name: 'Chamrousse', altitude: 1730, region: 'northern-alps' },
  { code: 'VILLA', massif: 'Vercors', name: 'Villard-de-Lans', altitude: 1027, region: 'northern-alps' },
  { code: 'LEGUA', massif: 'Vercors', name: 'Le Gua', altitude: 1646, region: 'northern-alps' },
  { code: 'MEIJE', massif: 'Oisans', name: 'La Meije (glacier du Vallon)', altitude: 3093, region: 'northern-alps' },
  {
    code: 'ECRIN',
    massif: 'Oisans',
    name: 'Les Écrins (glacier de Bonnepierre)',
    altitude: 2970,
    region: 'northern-alps',
  },
  { code: 'ORCIE', massif: 'Champsaur', name: 'Orcières', altitude: 2280, region: 'southern-alps' },
  { code: 'AGNEL', massif: 'Queyras', name: 'Col Agnel', altitude: 2627, region: 'southern-alps' },
  { code: 'PARPA', massif: 'Parpaillon', name: 'Col du Parpaillon', altitude: 2545, region: 'southern-alps' },
  { code: 'RESTE', massif: 'Ubaye', name: 'Restefond', altitude: 2550, region: 'southern-alps' },
  { code: 'MILLE', massif: 'Mercantour', name: 'Lac des Millefonts', altitude: 2430, region: 'southern-alps' },
  { code: 'SOUMC', massif: 'Aspe-Ossau', name: 'Soum Couy', altitude: 2142, region: 'pyrenees' },
  { code: 'LARDI', massif: 'Haute-Bigorre', name: 'Lac d’Ardiden', altitude: 2445, region: 'pyrenees' },
  { code: 'AIGTE', massif: 'Aure-Louron', name: 'Aiguillettes (tunnel de Bielsa)', altitude: 2120, region: 'pyrenees' },
  { code: 'LOUDE', massif: 'Aure-Louron', name: 'Loudenvielle', altitude: 1587, region: 'pyrenees' },
  { code: 'MAUPA', massif: 'Luchonnais', name: 'Maupas', altitude: 2430, region: 'pyrenees' },
  { code: 'PAULA', massif: 'Couserans', name: 'Port d’Aula', altitude: 2140, region: 'pyrenees' },
  { code: 'ASTON', massif: 'Haute-Ariège', name: 'Aston', altitude: 1781, region: 'pyrenees' },
  { code: 'HOSPI', massif: 'Haute-Ariège', name: 'L’Hospitalet', altitude: 2293, region: 'pyrenees' },
  { code: 'TARGA', massif: 'Cerdagne-Canigou', name: 'Targasonne', altitude: 1600, region: 'pyrenees' },
  { code: 'PUIGN', massif: 'Cerdagne-Canigou', name: 'Puigmal', altitude: 2461, region: 'pyrenees' },
  { code: 'CANIG', massif: 'Cerdagne-Canigou', name: 'Canigou', altitude: 2160, region: 'pyrenees' },
  { code: 'ANTHE', massif: 'Forez', name: 'Saint-Anthème', altitude: 1263, region: 'massif-central' },
  { code: 'BESSE', massif: 'Sancy', name: 'Superbesse', altitude: 1287, region: 'massif-central' },
  { code: 'PBOUC', massif: 'Cantal', name: 'Prat de Bouc', altitude: 1405, region: 'massif-central' },
  { code: 'MARKS', massif: 'Vosges', name: 'Markstein', altitude: 1184, region: 'jura-vosges' },
  { code: 'ROCHE', massif: 'Haut-Doubs', name: 'Rochejean', altitude: 1222, region: 'jura-vosges' },
  { code: 'PESSE', massif: 'Haut-Jura', name: 'La Pesse', altitude: 1133, region: 'jura-vosges' },
  { code: 'SPOND', massif: 'Cinto-Rotondo', name: 'Sponde', altitude: 1971, region: 'corsica' },
  { code: 'MANIC', massif: 'Cinto-Rotondo', name: 'Maniccia', altitude: 2379, region: 'corsica' },
];
