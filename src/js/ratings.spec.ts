// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { shortRating } from './ratings';

describe('shortRating', () => {
  it('keeps the difficulty of each activity, without engagement, risk, equipment or exposition', () => {
    expect(
      shortRating({
        global_rating: 'ED',
        rock_free_rating: '6c+',
        rock_required_rating: '6b',
        engagement_rating: 'II',
        exposition_rock_rating: 'E3',
        equipment_rating: 'P2+',
        risk_rating: 'X1',
      })
    ).toBe('ED 6c+>6b');
  });

  it('adds the aid rating', () => {
    expect(
      shortRating({ global_rating: 'ED5', rock_free_rating: '8a+', rock_required_rating: '7a', aid_rating: 'A0+' })
    ).toBe('ED5 8a+>7a A0+');
  });

  it("writes a boulder's grade in upper case", () => {
    expect(shortRating({ rock_free_rating: '4b', climbing_outdoor_type: 'bloc' })).toBe('4B');
    expect(shortRating({ rock_free_rating: '4b', climbing_outdoor_type: 'single' })).toBe('4b');
  });

  it('gives both technical ski ratings, the one there is, else the global Labande rating', () => {
    expect(
      shortRating({ ski_rating: '3.1', labande_ski_rating: 'S3', labande_global_rating: 'PD+', ski_exposition: 'E1' })
    ).toBe('3.1 / S3');
    expect(shortRating({ ski_rating: '4.2', labande_global_rating: 'AD' })).toBe('4.2');
    expect(shortRating({ labande_ski_rating: 'S4' })).toBe('S4');
    expect(shortRating({ labande_global_rating: 'PD+' })).toBe('PD+');
  });

  it('drops a required rock rating equal to the free one', () => {
    expect(shortRating({ global_rating: 'PD+', rock_free_rating: '4b', rock_required_rating: '4b' })).toBe('PD+ 4b');
  });

  it('joins the ratings of several activities', () => {
    expect(shortRating({ ski_rating: '3.1', labande_ski_rating: 'S3', hiking_rating: 'T5' })).toBe('3.1 / S3 T5');
  });

  it('is empty without a rating', () => {
    expect(shortRating({ height_diff_up: 500 })).toBe('');
  });
});
