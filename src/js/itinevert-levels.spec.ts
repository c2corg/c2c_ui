import { describe, expect, it } from 'vitest';

import { hasLevels, ITINEVERT_ACTIVITIES, ITINEVERT_LEVEL_IDS, levelPreset, levelToQuery } from './itinevert-levels';

describe('the levels of the landing page', () => {
  it('has the five levels of the mockup, from the easiest to the choice of the user', () => {
    expect(ITINEVERT_LEVEL_IDS).toEqual(['family', 'regular', 'confirmed', 'expert', 'custom']);
  });

  it('turns a level of hiking into the filters of the routes listing, as in the mockup', () => {
    expect(levelToQuery('family', 'hiking')).toEqual({ act: 'hiking', hrat: 'T1,T2', hdif: '0,600', time: '1,1' });
    expect(levelToQuery('regular', 'hiking')).toEqual({ act: 'hiking', hrat: 'T1,T3', hdif: '0,1200' });
    expect(levelToQuery('confirmed', 'hiking')).toEqual({ act: 'hiking', hrat: 'T1,T3' });
    expect(levelToQuery('expert', 'hiking')).toEqual({ act: 'hiking', hrat: 'T4,T5' });
  });

  it('uses the rating scale of the activity', () => {
    expect(levelToQuery('regular', 'snowshoeing')).toMatchObject({ act: 'snowshoeing', wrat: 'R1,R3' });
    expect(levelToQuery('confirmed', 'skitouring')).toMatchObject({ act: 'skitouring', trat: '1.1,3.3' });
    expect(levelToQuery('expert', 'mountain_climbing')).toMatchObject({ grat: 'D-,ED7' });
    expect(levelToQuery('family', 'rock_climbing')).toMatchObject({ frat: '2,4c' });
  });

  it('has the eleven activities of Camptocamp, with levels where their routes have a rating', () => {
    expect(ITINEVERT_ACTIVITIES).toHaveLength(11);
    expect(ITINEVERT_ACTIVITIES.filter((activity) => !hasLevels(activity))).toEqual(['paragliding', 'slacklining']);
    expect(levelToQuery('family', 'paragliding')).toEqual({ act: 'paragliding' });
    expect(levelToQuery('regular', 'via_ferrata')).toMatchObject({ krat: 'K1,K3', hdif: '0,1200' });
    expect(levelToQuery('expert', 'ice_climbing')).toMatchObject({ irat: '5+,7+' });
    expect(levelToQuery('confirmed', 'mountain_biking')).toMatchObject({ mbdr: 'V1,V4' });
  });

  it('has a preset of every level for every activity with levels', () => {
    for (const activity of ITINEVERT_ACTIVITIES.filter(hasLevels)) {
      for (const level of ITINEVERT_LEVEL_IDS.filter((id) => id !== 'custom')) {
        expect(levelPreset(level, activity).rating).toBeDefined();
      }
    }
  });

  it('adds no filter but the activity when the user chooses the filters', () => {
    expect(levelToQuery('custom', 'skitouring')).toEqual({ act: 'skitouring' });
  });
});
