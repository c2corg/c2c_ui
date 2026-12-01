// The positions of the sun and of the moon in the sky of a place, for the sun path of the 3D view and the sunshine
// times of a point (MapSun.vue).
// The sun: the NOAA formulas (from Meeus), within about 0.01° from 1900 to 2100. The moon: the low precision formulas
// of the Astronomical Almanac (as suncalc), within a few tenths of a degree, with its parallax: enough to draw its path.

const RAD = Math.PI / 180;

/** A direction in the sky: azimuth from the north, clockwise, and altitude above the horizontal, both in radians */
export type SkyPosition = { azimuth: number; altitude: number };

const julianDay = (date: Date) => date.getTime() / 86_400_000 + 2_440_587.5;

// the local sidereal time, in radians
function siderealTime(jd: number, lon: number): number {
  const t = (jd - 2_451_545) / 36_525;
  const gmst =
    280.460_618_37 + 360.985_647_366_29 * (jd - 2_451_545) + 0.000_387_933 * t * t - (t * t * t) / 38_710_000;
  return (gmst + lon) * RAD;
}

// from the equatorial coordinates (radians) to the sky of the place
function horizontal(rightAscension: number, declination: number, jd: number, lon: number, lat: number): SkyPosition {
  const hourAngle = siderealTime(jd, lon) - rightAscension;
  const phi = lat * RAD;
  const altitude = Math.asin(
    Math.sin(phi) * Math.sin(declination) + Math.cos(phi) * Math.cos(declination) * Math.cos(hourAngle)
  );
  const azimuth = Math.atan2(
    -Math.cos(declination) * Math.sin(hourAngle),
    Math.sin(declination) * Math.cos(phi) - Math.cos(declination) * Math.cos(hourAngle) * Math.sin(phi)
  );
  return { azimuth: (azimuth + 2 * Math.PI) % (2 * Math.PI), altitude };
}

/** The centre of the sun at `date`, seen from [lon, lat] (degrees), without refraction */
export function sunPosition(date: Date, lon: number, lat: number): SkyPosition {
  const jd = julianDay(date);
  const t = (jd - 2_451_545) / 36_525;
  const meanLongitude = 280.466_46 + t * (36_000.769_83 + t * 0.000_303_2);
  const meanAnomaly = (357.529_11 + t * (35_999.050_29 - 0.000_153_7 * t)) * RAD;
  const center =
    Math.sin(meanAnomaly) * (1.914_602 - t * (0.004_817 + 0.000_014 * t)) +
    Math.sin(2 * meanAnomaly) * (0.019_993 - 0.000_101 * t) +
    Math.sin(3 * meanAnomaly) * 0.000_289;
  const omega = (125.04 - 1934.136 * t) * RAD;
  const longitude = (meanLongitude + center - 0.005_69 - 0.004_78 * Math.sin(omega)) * RAD;
  const obliquity =
    (23 + (26 + (21.448 - t * (46.815 + t * (0.000_59 - t * 0.001_813))) / 60) / 60 + 0.002_56 * Math.cos(omega)) * RAD;
  const declination = Math.asin(Math.sin(obliquity) * Math.sin(longitude));
  const rightAscension = Math.atan2(Math.cos(obliquity) * Math.sin(longitude), Math.cos(longitude));
  return horizontal(rightAscension, declination, jd, lon, lat);
}

/** The centre of the moon at `date`, seen from [lon, lat] (degrees) on the surface (parallax), without refraction */
export function moonPosition(date: Date, lon: number, lat: number): SkyPosition {
  const d = julianDay(date) - 2_451_545;
  const meanLongitude = (218.316 + 13.176_396 * d) * RAD;
  const meanAnomaly = (134.963 + 13.064_993 * d) * RAD;
  const meanDistance = (93.272 + 13.22935 * d) * RAD;
  const longitude = meanLongitude + 6.289 * RAD * Math.sin(meanAnomaly);
  const latitude = 5.128 * RAD * Math.sin(meanDistance);
  const distance = 385_001 - 20_905 * Math.cos(meanAnomaly);
  const e = 23.4397 * RAD;
  const rightAscension = Math.atan2(
    Math.sin(longitude) * Math.cos(e) - Math.tan(latitude) * Math.sin(e),
    Math.cos(longitude)
  );
  const declination = Math.asin(
    Math.sin(latitude) * Math.cos(e) + Math.cos(latitude) * Math.sin(e) * Math.sin(longitude)
  );
  const position = horizontal(rightAscension, declination, julianDay(date), lon, lat);
  // seen from the surface, not from the centre of the earth: up to 1° lower
  position.altitude -= Math.asin((6378 / distance) * Math.cos(position.altitude));
  return position;
}

/**
 * The altitude as seen (radians), raised by the refraction of the air: Sæmundsson's formula, which takes the geometric
 * altitude (Bennett's takes the apparent one), for 10 °C and 1010 hPa
 */
export function apparentAltitude(altitude: number): number {
  const degrees = altitude / RAD;
  if (degrees < -2) return altitude;
  const minutes = 1.02 / Math.tan((degrees + 10.3 / (degrees + 5.11)) * RAD);
  return altitude + (minutes / 60) * RAD;
}

/** A position of the sun or of the moon in a day */
export type PathSample = SkyPosition & { date: Date };

/** The local midnight (of the browser) starting the day of `date` */
export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/**
 * The apparent positions of the sun (or of the moon) through the day of `day` (local, of the browser), every `step`
 * minutes, from midnight to midnight
 */
export function dayPath(body: 'sun' | 'moon', day: Date, lon: number, lat: number, step = 10): PathSample[] {
  const start = startOfDay(day);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1).getTime();
  const samples: PathSample[] = [];
  for (let time = start.getTime(); time <= end; time += step * 60_000) {
    samples.push(apparentPosition(body, new Date(time), lon, lat));
  }
  return samples;
}

/** The apparent position (with refraction) of the sun or of the moon at `date`, from [lon, lat] (degrees) */
export function apparentPosition(body: 'sun' | 'moon', date: Date, lon: number, lat: number): PathSample {
  const { azimuth, altitude } = (body === 'sun' ? sunPosition : moonPosition)(date, lon, lat);
  return { date, azimuth, altitude: apparentAltitude(altitude) };
}

/**
 * The moon as it is seen, from its position and that of the sun (in the sky of the same point): the fraction of its
 * disc lit (0 new, 1 full), and the direction of its lit side, the side towards the sun (radians, 0 towards the
 * increasing azimuths, π/2 straight up)
 */
export function moonPhase(moon: SkyPosition, sun: SkyPosition): { lit: number; towardsSun: number } {
  // unit vectors towards the east, the north and up
  const vector = ({ azimuth, altitude }: SkyPosition) => [
    Math.sin(azimuth) * Math.cos(altitude),
    Math.cos(azimuth) * Math.cos(altitude),
    Math.sin(altitude),
  ];
  const [m, s] = [vector(moon), vector(sun)];
  const cosine = Math.max(-1, Math.min(1, m[0] * s[0] + m[1] * s[1] + m[2] * s[2]));
  // the sky around the moon: towards the increasing azimuths, and up
  const [sinAz, cosAz] = [Math.sin(moon.azimuth), Math.cos(moon.azimuth)];
  const [sinAlt, cosAlt] = [Math.sin(moon.altitude), Math.cos(moon.altitude)];
  const across = s[0] * cosAz - s[1] * sinAz;
  const up = -s[0] * sinAz * sinAlt - s[1] * cosAz * sinAlt + s[2] * cosAlt;
  return { lit: (1 - cosine) / 2, towardsSun: Math.atan2(up, across) };
}
