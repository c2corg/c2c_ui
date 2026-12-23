import { afterEach, describe, expect, it, vi } from 'vitest';

import forum from './forum';

import { httpResponse } from '@/js/apis/http-test-utils';

const visible = [{ id: 251, name: 'visible', slug: 'visible' }];
const regular = (n: number) => ({ cooked: `<p>post ${n}</p>`, updated_at: `2026-12-0${n}`, post_type: 1 });
// what Discourse adds to a topic when a moderator unlists or pins it
const smallAction = { cooked: '', updated_at: '2026-12-09', post_type: 3 };

describe('forum announcements', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows the last regular post of the topoguide announcement topic, skipping the moderation actions after it', async () => {
    vi.spyOn(forum.http, 'get').mockResolvedValue(
      httpResponse({
        data: { tags: visible, post_stream: { posts: [regular(1), regular(2), smallAction] } },
      })
    );

    const { topic, post } = await forum.readAnnouncement('fr');

    expect(forum.http.get).toHaveBeenCalledWith('/t/-/198328/last.json');
    expect(post.cooked).toBe('<p>post 2</p>');
    expect(forum.hasTag(topic, 'visible')).toBe(true);
  });

  it('falls back to the english topic for a language without its own', async () => {
    vi.spyOn(forum.http, 'get').mockResolvedValue(httpResponse({ data: { post_stream: { posts: [regular(1)] } } }));

    await forum.readAnnouncement('zh_CN');

    expect(forum.http.get).toHaveBeenCalledWith('/t/-/198331/last.json');
  });

  it('shows the last regular post of the board topic, skipping the moderation actions after it', async () => {
    vi.spyOn(forum.http, 'get').mockResolvedValue(
      httpResponse({
        data: { tags: visible, post_stream: { posts: [regular(1), regular(2), smallAction, smallAction] } },
      })
    );

    const { post } = await forum.readBoardAnnouncement();

    expect(forum.http.get).toHaveBeenCalledWith('/t/-/323845/last.json');
    expect(post.cooked).toBe('<p>post 2</p>');
  });

  it('rejects when the end of the board topic has no regular post', async () => {
    vi.spyOn(forum.http, 'get').mockResolvedValue(httpResponse({ data: { post_stream: { posts: [smallAction] } } }));

    await expect(forum.readBoardAnnouncement()).rejects.toThrow('no regular post');
  });
});

describe('forum logout', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("closes the browser's forum session as an XHR, with the CSRF token of that session", async () => {
    vi.spyOn(forum.http, 'get').mockResolvedValue(httpResponse({ data: { csrf: 'the-token' } }));
    vi.spyOn(forum.http, 'delete').mockResolvedValue(httpResponse({ data: { redirect_url: '/' } }));

    await forum.logout('alice forum');

    const xhr = { 'X-Requested-With': 'XMLHttpRequest' };
    expect(forum.http.get).toHaveBeenCalledWith('/session/csrf', { withCredentials: true, headers: xhr });
    expect(forum.http.delete).toHaveBeenCalledWith('/session/alice%20forum', {
      withCredentials: true,
      headers: { ...xhr, 'X-CSRF-Token': 'the-token' },
    });
  });

  it('does not sign out without a CSRF token', async () => {
    vi.spyOn(forum.http, 'get').mockRejectedValue(new Error('network'));
    vi.spyOn(forum.http, 'delete');

    await expect(forum.logout('alice')).rejects.toThrow('network');
    expect(forum.http.delete).not.toHaveBeenCalled();
  });
});

describe('forum tagged topics', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const event = { id: 372176, title: 'Lancement du Challenge', slug: 'lancement', created_at: '2026-12-14T10:00:00Z' };

  it('reads the topics of a tag', async () => {
    vi.spyOn(forum.http, 'get').mockResolvedValue(httpResponse({ data: { topic_list: { topics: [event] } } }));

    const topics = await forum.getTaggedTopics('mobilite-douce');

    expect(forum.http.get).toHaveBeenCalledWith('/tag/mobilite-douce.json');
    expect(topics).toEqual([event]);
    expect(forum.topicUrl(event)).toMatch(/\/t\/lancement\/372176$/);
  });

  it('has no topics while nobody has used the tag', async () => {
    vi.spyOn(forum.http, 'get').mockRejectedValue({ response: { status: 404 } });

    await expect(forum.getTaggedTopics('mobilite-douce')).resolves.toEqual([]);
  });
});
