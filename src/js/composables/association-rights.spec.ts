// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { associatedCount, canAdd, canRemove, lastImageLinkOptions, removalBlock } from './association-rights';

const user = { isModerator: false, id: 7 };
const moderator = { isModerator: true, id: 1 };

describe('association rights', () => {
  it('adds a document, but not itself, a forbidden child, or an indoor climbing site to a route', () => {
    const route = { type: 'r', document_id: 10 };
    expect(canAdd(route, { type: 'w', document_id: 20, waypoint_type: 'summit' }, user)).toBe(true);
    expect(canAdd(route, { type: 'r', document_id: 10 }, moderator)).toBe(false);
    expect(canAdd(route, { type: 'w', document_id: 20 }, moderator, [{ document_id: 20 }])).toBe(false);
    expect(canAdd(route, { type: 'w', document_id: 21, waypoint_type: 'climbing_indoor' }, moderator)).toBe(false);
  });

  it('leaves the waypoint links, personal articles and reports to the moderators', () => {
    const waypoint = { type: 'w', document_id: 10 };
    expect(canAdd(waypoint, { type: 'w', document_id: 20 }, user)).toBe(false);
    expect(canAdd(waypoint, { type: 'w', document_id: 20 }, moderator)).toBe(true);
    // but the access of a hut or of a climbing site, whichever is the parent
    const access = { type: 'w', document_id: 21, waypoint_type: 'access' };
    for (const waypoint_type of ['hut', 'climbing_outdoor']) {
      expect(canAdd({ ...waypoint, waypoint_type }, access, user)).toBe(true);
      expect(canAdd(access, { ...waypoint, waypoint_type }, user)).toBe(true);
    }
    expect(canAdd({ ...waypoint, waypoint_type: 'summit' }, access, user)).toBe(false);
    expect(canAdd(access, { ...access, document_id: 22 }, user)).toBe(false);
    expect(canAdd(waypoint, { type: 'a', document_id: 30, article_type: 'personal' }, user)).toBe(false);
    expect(canAdd(waypoint, { type: 'x', document_id: 40 }, user)).toBe(false);
  });

  it('lets a user remove anything from their outing but themselves', () => {
    const outing = { type: 'o', document_id: 10, associations: { routes: [{}] } };
    expect(canRemove(outing, { type: 'r', document_id: 20 }, user)).toBe(true);
    expect(canRemove(outing, { type: 'u', document_id: 7 }, user)).toBe(false);
    expect(canRemove(outing, { type: 'u', document_id: 8 }, user)).toBe(true);
  });

  it('blocks, for everyone, removing the last route or user of an outing', () => {
    const outing = { type: 'o', document_id: 10, associations: { routes: [{}], users: [{}] } };
    expect(removalBlock(outing, { type: 'r', document_id: 20 })).toBe('last_route');
    expect(removalBlock(outing, { type: 'u', document_id: 7 })).toBe('last_user');
    const shared = { ...outing, associations: { routes: [{}, {}], users: [{}, {}] } };
    expect(removalBlock(shared, { type: 'r', document_id: 20 })).toBeNull();
    expect(removalBlock(shared, { type: 'u', document_id: 7 })).toBeNull();
    // the lists missing: not blocked, the API decides
    expect(removalBlock({ type: 'o', document_id: 10 }, { type: 'r', document_id: 20 })).toBeNull();
  });

  it('blocks removing the last document of an image', () => {
    // on the page of the image: its lists
    const image = { type: 'i', document_id: 60, associations: { outings: [{}], routes: [] } };
    expect(removalBlock(image, { type: 'o', document_id: 10 })).toBe('last_document_of_image');
    const shared = { ...image, associations: { outings: [{}], routes: [{}] } };
    expect(removalBlock(shared, { type: 'o', document_id: 10 })).toBeNull();
    // listed on another page: the counts read when the editor opens
    const outing = { type: 'o', document_id: 10 };
    expect(removalBlock(outing, { type: 'i', document_id: 60 }, { 60: 1 })).toBe('last_document_of_image');
    expect(removalBlock(outing, { type: 'i', document_id: 60 }, { 60: 2 })).toBeNull();
    expect(removalBlock(outing, { type: 'i', document_id: 60 })).toBeNull();
  });

  it('offers to delete an image instead of removing its last document, or to a moderator to leave it orphan', () => {
    const now = new Date().toISOString();
    const personal = { document_id: 60, image_type: 'personal', creator: { user_id: 7, created_at: now } };
    // its author during the deletion period: delete only
    expect(lastImageLinkOptions(personal, user)).toEqual({ canDelete: true, canOrphan: false });
    // too old, or another user's, or a collaborative image: nothing
    const old = { ...personal, creator: { user_id: 7, created_at: '2020-01-01T00:00:00Z' } };
    expect(lastImageLinkOptions(old, user)).toEqual({ canDelete: false, canOrphan: false });
    expect(lastImageLinkOptions(personal, { isModerator: false, id: 8 })).toEqual({
      canDelete: false,
      canOrphan: false,
    });
    expect(lastImageLinkOptions({ ...personal, image_type: 'collaborative' }, user)).toEqual({
      canDelete: false,
      canOrphan: false,
    });
    // a moderator: both, whatever its age
    expect(lastImageLinkOptions(old, moderator)).toEqual({ canDelete: true, canOrphan: true });
    // the image not read: no deletion from here
    expect(lastImageLinkOptions(null, moderator)).toEqual({ canDelete: false, canOrphan: true });
    expect(lastImageLinkOptions({ document_id: 60 }, user)).toEqual({ canDelete: false, canOrphan: false });
  });

  it('counts the documents of the association lists, not the pages of recent outings', () => {
    expect(
      associatedCount({ associations: { routes: [{}, {}], users: [{}], recent_outings: { documents: [{}] } } })
    ).toBe(3);
  });

  it('lets a user remove from their own profile, and their own outings', () => {
    expect(canRemove({ type: 'u', document_id: 7 }, { type: 'a', document_id: 30 }, user)).toBe(true);
    const profile = { type: 'u', document_id: 8 };
    expect(canRemove(profile, { type: 'o', document_id: 50, author: { user_id: 7 } }, user)).toBe(true);
    expect(canRemove(profile, { type: 'o', document_id: 51, author: { user_id: 9 } }, user)).toBe(false);
    expect(canRemove(profile, { type: 'i', document_id: 60 }, user)).toBe(false);
  });
});
