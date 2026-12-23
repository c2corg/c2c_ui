import * as z from 'zod/mini';

import BaseApi from '@/js/apis/BaseApi';
import { checkResponse } from '@/js/apis/check-response';
import config from '@/js/config';

// what the UI reads of Discourse's answers, checked when they arrive (check-response.ts)
const forumUser = z.object({ username: z.string(), avatar_template: z.string() });
type ForumUser = z.input<typeof forumUser>;

const topic = z.object({
  last_poster_username: z.string(),
  // recent Discourse gives tags as objects ({ id, name, slug }), older ones as plain strings
  tags: z.optional(z.array(z.union([z.string(), z.object({ name: z.string() })]))),
  // not from Discourse: linked by getLatest()
  last_poster_user: z.optional(forumUser),
});
type Topic = z.input<typeof topic>;

const latestTopics = z.object({ users: z.array(forumUser), topic_list: z.object({ topics: z.array(topic) }) });

// the topics of a tag (the soft mobility events of Itinévert), the latest activity first
const taggedTopic = z.object({ id: z.number(), title: z.string(), slug: z.string(), created_at: z.string() });
export type TaggedTopic = z.output<typeof taggedTopic>;
const taggedTopics = z.object({ topic_list: z.object({ topics: z.array(taggedTopic) }) });

// the announcements show a post of their topic, when the topic has the visible tag
// post_type: 1 for a regular post; Discourse adds a small action post (3) for each moderation action on the topic
// (unlisted, pinned, closed...), and moderator action posts (2) for some
const REGULAR_POST_TYPE = 1;
const post = z.object({ cooked: z.string(), updated_at: z.string(), post_type: z.optional(z.number()) });
const topicWithPosts = z.extend(z.pick(topic, { tags: true }), { post_stream: z.object({ posts: z.array(post) }) });

// Discourse does not resolve a topic from its slug alone (/t/annonce-fr.json) anymore: the id is required.
// /t/id_for/<slug> could give it, but fails when another topic hidden from visitors uses the same slug,
// which is the case for annonce-fr and publication-ca: ids are hardcoded instead.
const ANNOUNCEMENT_TOPIC_IDS: Record<string, number> = {
  fr: 198328,
  it: 198329,
  en: 198331,
  de: 198332,
  es: 198333,
  ca: 198334,
  eu: 198335,
};
// Languages without their own announcement topic (zh_CN, hu, sl) fall back to the english one
const ANNOUNCEMENT_FALLBACK_LANG = 'en';
const BOARD_ANNOUNCEMENT_TOPIC_ID = 323845;

// the counts of unread notifications, as Discourse gives them in the current user and on its notification channel
const notificationCounts = z.object({
  unread_notifications: z.number(),
  unread_high_priority_notifications: z.number(),
});
export type NotificationCounts = z.input<typeof notificationCounts>;

// the forum user of the browser's forum session
const currentSession = z.object({
  current_user: z.extend(notificationCounts, {
    id: z.number(),
    username: z.string(),
    // id of the last message on the user's MessageBus notification channel
    notification_channel_position: z.nullable(z.number()),
    // the staff of the forum: they see the moderation page
    moderator: z.optional(z.boolean()),
    admin: z.optional(z.boolean()),
  }),
});
export type CurrentForumUser = z.input<typeof currentSession>['current_user'];

// the CSRF token of the browser's forum session, required by the forum's write requests
const csrfToken = z.object({ csrf: z.string() });

const messageBusMessages = z.array(z.object({ channel: z.string(), message_id: z.number(), data: z.unknown() }));
export type MessageBusMessage = z.input<typeof messageBusMessages>[number];

class Forum extends BaseApi {
  constructor() {
    super(config.urls.forum);
  }

  get url() {
    return config.urls.forum;
  }

  /** The topics of a tag, the latest activity first; none while nobody has used the tag (Discourse answers 404) */
  getTaggedTopics(tag: string): Promise<TaggedTopic[]> {
    const path = `/tag/${encodeURIComponent(tag)}.json`;
    return this.http.get(path).then(
      ({ data }) => checkResponse(taggedTopics, data, `GET ${path}`).topic_list.topics,
      (error: unknown) => {
        if ((error as { response?: { status?: number } })?.response?.status === 404) {
          return [];
        }
        throw error;
      }
    );
  }

  topicUrl(topic: { id: number; slug: string }): string {
    return `${this.url}/t/${topic.slug}/${topic.id}`;
  }

  getTopic(topicId: number | string) {
    return this.get('/t/' + topicId + '.json');
  }

  getLatest(excludeCategoryIds?: number[]) {
    const query = excludeCategoryIds
      ? '?' + excludeCategoryIds.map((id) => `exclude_category_ids[]=${id}`).join('&')
      : '';

    const result = this.getValidated(`/latest.json${query}`, latestTopics);

    result.then(function (response) {
      const users: Record<string, ForumUser> = {};
      response.data.users.forEach((user) => (users[user.username] = user));
      response.data.topic_list.topics.forEach((topic) => (topic.last_poster_user = users[topic.last_poster_username]));
    });

    return result;
  }

  // Resolves with the topic and its last regular post, skipping the posts Discourse adds for moderation actions.
  // Discourse redirects /t/-/<id>/last to a topic window ending with the last post, wherever it is in the topic
  getLastPost(topicId: number) {
    return this.http.get(`/t/-/${topicId}/last.json`).then(({ data }) => {
      const topic = checkResponse(topicWithPosts, data, `GET /t/-/${topicId}/last.json`);
      const post = [...topic.post_stream.posts]
        .reverse()
        .find((post) => post.post_type === undefined || post.post_type === REGULAR_POST_TYPE);
      if (!post) {
        throw new Error(`Forum topic ${topicId} has no regular post at its end`);
      }
      return { topic, post };
    });
  }

  // The banner of the topoguide is the last regular post of its topic: a new post for each announcement, or the edit
  // of the current one
  readAnnouncement(lang: string) {
    return this.getLastPost(ANNOUNCEMENT_TOPIC_IDS[lang] || ANNOUNCEMENT_TOPIC_IDS[ANNOUNCEMENT_FALLBACK_LANG]);
  }

  // The board posts a new message in its topic for each announcement: the last one is shown
  readBoardAnnouncement() {
    return this.getLastPost(BOARD_ANNOUNCEMENT_TOPIC_ID);
  }

  // Recent Discourse returns tags as objects ({ id, name, slug }), older ones as plain strings
  hasTag(topic: Pick<Topic, 'tags'>, name: string) {
    return (topic.tags || []).some((tag) => (typeof tag === 'string' ? tag : tag.name) === name);
  }

  // The forum session of the browser, from the forum cookie: rejects with a 404 without one
  getCurrentUser() {
    return this.http
      .get('/session/current.json', { withCredentials: true })
      .then(({ data }) => checkResponse(currentSession, data, 'GET /session/current.json').current_user);
  }

  // Closes the forum session of this browser only, as the forum's own sign out does: the sessions of the user on their
  // other devices stay open. As an XHR (X-Requested-With), Discourse answers in JSON instead of redirecting to its
  // logout_redirect, the page that signs out of camptocamp.org. Discourse ignores the username in the path.
  async logout(username: string) {
    const headers = { 'X-Requested-With': 'XMLHttpRequest' };
    const { data } = await this.http.get('/session/csrf', { withCredentials: true, headers });
    const { csrf } = checkResponse(csrfToken, data, 'GET /session/csrf');
    await this.http.delete(`/session/${encodeURIComponent(username)}`, {
      withCredentials: true,
      headers: { ...headers, 'X-CSRF-Token': csrf },
    });
  }

  // One poll of Discourse's MessageBus, with the forum cookie: the messages published on the channels after the given
  // positions. A long poll waits for one (Discourse answers after 25 s at most), a short one answers at once.
  // Without the Access-Control-Allow-Credentials header on the forum's answer, the browser rejects it (network error).
  pollMessageBus(clientId: string, positions: Record<string, number>, long: boolean, signal?: AbortSignal) {
    const url = `/message-bus/${clientId}/poll` + (long ? '' : '?dlp=t');
    const body = new URLSearchParams(Object.entries(positions).map(([channel, id]) => [channel, String(id)]));
    return (
      this.http
        // Dont-Chunk: one answer per message, instead of a stream that the client only reads once it ends
        .post(url, body, { withCredentials: true, signal, headers: { 'Dont-Chunk': 'true' } })
        .then(({ data }) => checkResponse(messageBusMessages, data, 'POST /message-bus/poll'))
    );
  }

  // Technically not part of the API, but this helper
  // is probably at the best place here...
  getAvatarUrl(user: Pick<ForumUser, 'avatar_template'>, size: number | string) {
    const template = user.avatar_template.startsWith('/') ? this.url + user.avatar_template : user.avatar_template;
    return template.replace('{size}', String(size));
  }

  // the avatar of a user from their username, where no avatar_template is at hand (one picture for the wiki and the
  // forum, through SSO): Discourse serves the current one at /user_avatar/<forum host>/<username>/<size>/1_1.png
  getUserAvatarUrl(username: string, size: number | string) {
    const host = this.url.replace(/^https?:\/\//, '').replace(/\/$/, '');
    return `${this.url}/user_avatar/${host}/${encodeURIComponent(username.toLowerCase())}/${size}/1_1.png`;
  }
}

export default new Forum();
