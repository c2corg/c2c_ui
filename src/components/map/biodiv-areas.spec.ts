// @vitest-environment node
import { describe, expect, it } from 'vitest';

import {
  BIODIV_KINDS,
  BIODIV_STATUSES,
  biodivKind,
  biodivKindOf,
  biodivRuleName,
  biodivStatus,
  biodivStatusOf,
  geometryAreaKm2,
  isAerialArea,
  isAerialRule,
  isLargeArea,
  OTHER_KIND,
  sensitiveAreaHeader,
} from './biodiv-areas';

describe('biodiv-areas', () => {
  it('names the header of the card of an area as the translated message of its former window, without its colon', () => {
    expect(sensitiveAreaHeader((message) => message)).toBe('Sensitive area');
    expect(sensitiveAreaHeader((message) => (message === 'Sensitive area:' ? 'Zone sensible :' : message))).toBe(
      'Zone sensible'
    );
  });

  it('reads the kind of an area in its name, in French, English or Italian', () => {
    expect(biodivKind("Réserve naturelle nationale du Bout du Lac d'Annecy")).toBe('nature-reserve');
    expect(biodivKind('Réserve Naturelle Régionale de la Tourbière des Saisies')).toBe('nature-reserve');
    expect(biodivKind('Zone de protection de biotopes (APPB) Roselières du Lac d’Annecy')).toBe('biotope-order');
    expect(biodivKind("AIPB de l'Etournel")).toBe('biotope-order');
    expect(biodivKind("Zone de protection d'habitats naturels (APPHN) Mont-Blanc")).toBe('biotope-order');
    expect(biodivKind('Zone de quiétude de la faune sauvage Varambon')).toBe('quiet-zone');
    expect(biodivKind('Réserve Nationale de Chasse et de Faune Sauvage des Bauges')).toBe('hunting-reserve');
    expect(biodivKind('Zone de Recherche de Coutarse')).toBe('hunting-reserve');
    expect(biodivKind('Tétras lyre - hiver')).toBe('grouse');
    expect(biodivKind('Black grouse - winter')).toBe('grouse');
    expect(biodivKind('Lagopède alpin - hiver')).toBe('grouse');
    expect(biodivKind("Grand-duc d'Europe")).toBe('birds-of-prey');
    expect(biodivKind('AM - Gypaète barbu - survol - Bargy')).toBe('birds-of-prey');
    expect(biodivKind('Grands rapaces du Lubéron')).toBe('birds-of-prey');
    expect(biodivKind('Rapaci rupicoli')).toBe('birds-of-prey');
    expect(biodivKind('Birds of prey - nesting')).toBe('birds-of-prey');
    // the cliff birds, as Biodiv'Sports names its area 2612 in French, English and Italian
    expect(biodivKind('Oiseaux rupestres')).toBe('birds-of-prey');
    expect(biodivKind('Cliff nesting birds')).toBe('birds-of-prey');
    expect(biodivKind('uccelli di roccia')).toBe('birds-of-prey');
    // an order of protection for birds of prey stays an order of protection
    expect(biodivKind('APPB des rapaces de la falaise')).toBe('biotope-order');
    expect(biodivKind('Chamois')).toBe('mammals');
    expect(biodivKind('Chauves-souris - hiver')).toBe('mammals');
    expect(biodivKind('Site RAMSAR Tourbières')).toBe('other');
    expect(biodivKind(undefined)).toBe('other');
  });

  it('takes an order of protection about a species for an order of protection', () => {
    expect(biodivKind('APPB Faucon pèlerin et Hibou grand-duc')).toBe('biotope-order');
    expect(biodivKind('Zone de quiétude du Lagopède alpin')).toBe('quiet-zone');
  });

  it('gives each kind its label, and one to an unknown kind', () => {
    const labels = [...BIODIV_KINDS, OTHER_KIND].map(({ label }) => label);
    expect(new Set(labels).size).toBe(labels.length);
    expect(biodivKindOf('grouse').label).toBe('Grouse and ptarmigan');
    expect(biodivKindOf('unknown')).toBe(OTHER_KIND);
  });

  it('tells a regulated area from a recommended one, in the colours of the Swiss map', () => {
    // the regulations Biodiv'Sports gives
    expect(biodivStatus('other', [{ code: 'CAMPING-FORBIDDEN', name: 'Camping interdit' }])).toBe('regulated');
    // a reserve or an order of protection without them
    expect(biodivStatus('nature-reserve', [])).toBe('regulated');
    expect(biodivStatus('biotope-order', undefined)).toBe('regulated');
    // the area of a species
    expect(biodivStatus('grouse', [])).toBe('recommended');
    expect(biodivStatus(undefined, undefined)).toBe('recommended');
    expect(BIODIV_STATUSES.regulated.color).toBe('rgb(251, 52, 24)');
    expect(BIODIV_STATUSES.recommended.color).toBe('rgb(251, 201, 0)');
  });

  it('takes the status kept by the map, or tells it again from the kind and rules of an older one', () => {
    expect(biodivStatusOf({ status: 'regulated', kind: 'grouse' })).toBe(BIODIV_STATUSES.regulated);
    expect(biodivStatusOf({ status: 'recommended', kind: 'nature-reserve' })).toBe(BIODIV_STATUSES.recommended);
    expect(biodivStatusOf({ kind: 'nature-reserve' })).toBe(BIODIV_STATUSES.regulated);
    expect(biodivStatusOf({ status: 'unknown', kind: 'grouse' })).toBe(BIODIV_STATUSES.recommended);
  });

  it('tells what concerns flying', () => {
    expect(isAerialArea([3, 1])).toBe(true);
    expect(isAerialArea([1, 2])).toBe(false);
    expect(isAerialArea(undefined)).toBe(false);
    expect(isAerialRule({ code: 'PARAGLIDING-FORBIDDEN', name: '' })).toBe(true);
    expect(isAerialRule({ code: 'NON-MOTORIZED-AIRCRAFT-REGULATED', name: '' })).toBe(true);
    expect(isAerialRule({ code: 'DOGS-FORBIDDEN', name: '' })).toBe(false);
  });

  it("names a regulation, by its code when Biodiv'Sports has no name for it", () => {
    expect(biodivRuleName({ code: 'PARAGLIDING-FORBIDDEN', name: 'Parapente interdit' })).toBe('Parapente interdit');
    expect(biodivRuleName({ code: 'MOTORIZED-AIRCRAFT-REGULATED', name: null })).toBe('Motorized aircraft regulated');
    expect(biodivRuleName({ code: 'HORSE-FORBIDDEN', name: '' })).toBe('Horse forbidden');
  });

  describe('the size of an area', () => {
    // a square of 0.1° at 45°N: 11.1 km by 7.9 km, 87.6 km²
    const square = (lon: number, lat: number, side: number) => [
      [lon, lat],
      [lon + side, lat],
      [lon + side, lat + side],
      [lon, lat + side],
      [lon, lat],
    ];

    it('is in km², whatever the direction of the ring, the holes taken off', () => {
      expect(geometryAreaKm2({ type: 'Polygon', coordinates: [square(6, 45, 0.1)] })).toBeCloseTo(87.6, 0);
      expect(geometryAreaKm2({ type: 'Polygon', coordinates: [square(6, 45, 0.1).reverse()] })).toBeCloseTo(87.6, 0);
      expect(
        geometryAreaKm2({ type: 'Polygon', coordinates: [square(6, 45, 0.1), square(6.02, 45.02, 0.05)] })
      ).toBeCloseTo(87.6 * 0.75, 0);
      expect(
        geometryAreaKm2({ type: 'MultiPolygon', coordinates: [[square(6, 45, 0.1)], [square(7, 45, 0.1)]] })
      ).toBeCloseTo(175.2, 0);
      expect(geometryAreaKm2({ type: 'Point', coordinates: [6, 45] })).toBe(0);
      expect(geometryAreaKm2(null)).toBe(0);
    });

    it('makes an area large over 10 km²: a nature reserve over a massif, not the area of a species', () => {
      expect(isLargeArea({ type: 'Polygon', coordinates: [square(6, 45, 0.1)] })).toBe(true);
      // 0.03°: under 8 km²
      expect(isLargeArea({ type: 'Polygon', coordinates: [square(6, 45, 0.03)] })).toBe(false);
    });
  });
});
