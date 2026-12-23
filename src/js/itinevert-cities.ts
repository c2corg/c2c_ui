/**
 * The towns of the Itinévert landing page, each with a page of ideas without a car (the validated mockup): its position
 * (a central station, where the exit gates are looked for) and its insee code, so that its exit gates come from the
 * cache of the API (keyed by town) after the first visit, without any Navitia call.
 */
export type ItinevertCity = { slug: string; name: string; lon: number; lat: number; insee: string };

export const ITINEVERT_CITIES: readonly ItinevertCity[] = [
  { slug: 'aix-marseille-provence', name: 'Aix-Marseille-Provence', lon: 5.3806, lat: 43.3028, insee: '13055' },
  { slug: 'bordeaux', name: 'Bordeaux', lon: -0.5566, lat: 44.8259, insee: '33063' },
  { slug: 'brest', name: 'Brest', lon: -4.4789, lat: 48.388, insee: '29019' },
  { slug: 'clermont-ferrand', name: 'Clermont-Ferrand', lon: 3.1003, lat: 45.7787, insee: '63113' },
  { slug: 'dijon', name: 'Dijon', lon: 5.0275, lat: 47.3233, insee: '21231' },
  { slug: 'grenoble', name: 'Grenoble', lon: 5.7146, lat: 45.1914, insee: '38185' },
  { slug: 'lille', name: 'Lille', lon: 3.0707, lat: 50.6366, insee: '59350' },
  { slug: 'lyon', name: 'Lyon', lon: 4.8597, lat: 45.7606, insee: '69123' },
  { slug: 'metz', name: 'Metz', lon: 6.1771, lat: 49.1098, insee: '57463' },
  { slug: 'montpellier', name: 'Montpellier', lon: 3.8803, lat: 43.6046, insee: '34172' },
  { slug: 'nancy', name: 'Nancy', lon: 6.1744, lat: 48.6898, insee: '54395' },
  { slug: 'nantes', name: 'Nantes', lon: -1.5424, lat: 47.2173, insee: '44109' },
  { slug: 'nice', name: 'Nice', lon: 7.262, lat: 43.7046, insee: '06088' },
  { slug: 'orleans', name: 'Orléans', lon: 1.9046, lat: 47.9078, insee: '45234' },
  { slug: 'paris', name: 'Paris', lon: 2.3488, lat: 48.8534, insee: '75056' },
  { slug: 'rennes', name: 'Rennes', lon: -1.6728, lat: 48.1035, insee: '35238' },
  { slug: 'rouen', name: 'Rouen', lon: 1.0939, lat: 49.449, insee: '76540' },
  { slug: 'saint-etienne', name: 'Saint-Étienne', lon: 4.3992, lat: 45.4434, insee: '42218' },
  { slug: 'strasbourg', name: 'Strasbourg', lon: 7.7344, lat: 48.585, insee: '67482' },
  { slug: 'toulon', name: 'Toulon', lon: 5.9293, lat: 43.1281, insee: '83137' },
  { slug: 'toulouse', name: 'Toulouse', lon: 1.4537, lat: 43.611, insee: '31555' },
  { slug: 'tours', name: 'Tours', lon: 0.6936, lat: 47.3897, insee: '37261' },
];

/**
 * The collaborative article of a town ("the word of the members"), by slug: none yet, the community writes them, then
 * their ids go here
 */
export const ITINEVERT_CITY_ARTICLES: Readonly<Record<string, number>> = {};

export function findCity(slug: unknown): ItinevertCity | undefined {
  return ITINEVERT_CITIES.find((city) => city.slug === slug);
}

/** A few items drawn at random, so that not everybody goes to the same place */
export function drawAtRandom<T>(items: readonly T[], count: number, random: () => number = Math.random): T[] {
  const pool = [...items];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count);
}
