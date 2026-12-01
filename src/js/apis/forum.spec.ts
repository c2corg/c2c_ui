import { afterEach, describe, expect, it, vi } from 'vitest';

import forum from './forum';

const visible = [{ id: 251, name: 'visible', slug: 'visible' }];
const regular = (n: number) => ({ cooked: `<p>post ${n}</p>`, updated_at: `2026-12-0${n}`, post_type: 1 });
// what Discourse adds to a topic when a moderator unlists or pins it
const smallAction = { cooked: '', updated_at: '2026-12-09', post_type: 3 };

describe('forum announcements', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows the last regular post of the topoguide announcement topic, skipping the moderation actions after it', async () => {
    vi.spyOn(forum.axios, 'get').mockResolvedValue({
      data: { tags: visible, post_stream: { posts: [regular(1), regular(2), smallAction] } },
    });

    const { topic, post } = await forum.readAnnouncement('fr');

    expect(forum.axios.get).toHaveBeenCalledWith('/t/-/198328/last.json');
    expect(post.cooked).toBe('<p>post 2</p>');
    expect(forum.hasTag(topic, 'visible')).toBe(true);
  });

  it('falls back to the english topic for a language without its own', async () => {
    vi.spyOn(forum.axios, 'get').mockResolvedValue({ data: { post_stream: { posts: [regular(1)] } } });

    await forum.readAnnouncement('zh_CN');

    expect(forum.axios.get).toHaveBeenCalledWith('/t/-/198331/last.json');
  });

  it('shows the last regular post of the board topic, skipping the moderation actions after it', async () => {
    vi.spyOn(forum.axios, 'get').mockResolvedValue({
      data: { tags: visible, post_stream: { posts: [regular(1), regular(2), smallAction, smallAction] } },
    });

    const { post } = await forum.readBoardAnnouncement();

    expect(forum.axios.get).toHaveBeenCalledWith('/t/-/323845/last.json');
    expect(post.cooked).toBe('<p>post 2</p>');
  });

  it('rejects when the end of the board topic has no regular post', async () => {
    vi.spyOn(forum.axios, 'get').mockResolvedValue({ data: { post_stream: { posts: [smallAction] } } });

    await expect(forum.readBoardAnnouncement()).rejects.toThrow('no regular post');
  });
});
