import { describe, expect, it } from 'vitest';

import { drawAtRandom, findCity, ITINEVERT_CITIES } from './itinevert-cities';

describe('the towns of Itinévert', () => {
  it('has the 22 towns of the mockup, each once, with an insee code', () => {
    expect(ITINEVERT_CITIES).toHaveLength(22);
    expect(new Set(ITINEVERT_CITIES.map((city) => city.slug)).size).toBe(22);
    for (const city of ITINEVERT_CITIES) {
      expect(city.slug).toMatch(/^[a-z-]+$/);
      expect(city.insee).toMatch(/^\d{5}$/);
      // in metropolitan France
      expect(city.lon).toBeGreaterThan(-5);
      expect(city.lon).toBeLessThan(8.5);
      expect(city.lat).toBeGreaterThan(42);
      expect(city.lat).toBeLessThan(51.5);
    }
  });

  it('finds a town by its slug', () => {
    expect(findCity('grenoble')?.name).toBe('Grenoble');
    expect(findCity('atlantis')).toBeUndefined();
  });
});

describe('drawAtRandom', () => {
  it('draws a few different items', () => {
    const items = [1, 2, 3, 4, 5, 6, 7, 8];
    const drawn = drawAtRandom(items, 3);

    expect(drawn).toHaveLength(3);
    expect(new Set(drawn).size).toBe(3);
    expect(drawn.every((item) => items.includes(item))).toBe(true);
  });

  it('draws all the items when there are few', () => {
    expect(drawAtRandom([1, 2], 6).sort()).toEqual([1, 2]);
  });

  it('leaves the list as it is', () => {
    const items = [1, 2, 3];
    drawAtRandom(items, 2, () => 0);

    expect(items).toEqual([1, 2, 3]);
  });
});
