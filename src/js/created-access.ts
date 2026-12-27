// An access created in a new tab, from the form that lacks it (AccessPanel.vue): once saved, the new tab gives it to
// the form, which links it. By messages between the tabs, not by an association saved with the access: the document of
// the form may be new, without an id yet, and its unsaved changes stay in its tab.
//
//   const { id, stop } = onAccessCreated((access) => …); // the form, whose link has ?link_to=<id>
//   if (await giveCreatedAccess(id, access)) …           // the new tab: true once the form has linked it
import type { C2cDocument } from '@/js/vue-plugins/document-utils';

const CHANNEL = 'c2corg-created-access';
// a tab in the background may be slow to answer, or asleep on a phone: it links the access when it wakes up
export const ANSWER_MS = 3000;

type Message = { to: string; access: C2cDocument } | { linked: string };

export function onAccessCreated(link: (access: C2cDocument) => void): { id: string; stop: () => void } {
  const id = crypto.randomUUID();
  if (typeof BroadcastChannel === 'undefined') {
    return { id, stop: () => undefined };
  }
  const channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = ({ data }: MessageEvent<Message>) => {
    if ('to' in data && data.to === id) {
      link(data.access);
      channel.postMessage({ linked: id } satisfies Message);
    }
  };
  return { id, stop: () => channel.close() };
}

/** Whether the form that asked for the access has linked it: false when its tab is closed, or does not answer */
export function giveCreatedAccess(to: string, access: C2cDocument): Promise<boolean> {
  if (typeof BroadcastChannel === 'undefined') {
    return Promise.resolve(false);
  }
  return new Promise((resolve) => {
    const channel = new BroadcastChannel(CHANNEL);
    const end = (linked: boolean) => {
      clearTimeout(timer);
      channel.close();
      resolve(linked);
    };
    const timer = setTimeout(() => end(false), ANSWER_MS);
    channel.onmessage = ({ data }: MessageEvent<Message>) => {
      if ('linked' in data && data.linked === to) {
        end(true);
      }
    };
    // what the form shows of it. A copy: a message can't hold the reactive objects of the form
    const { waypoint_type, elevation, public_transportation_rating, geometry, locales, document_id } = access;
    const shown = { document_id, type: 'w', waypoint_type, elevation, public_transportation_rating, geometry, locales };
    channel.postMessage({ to, access: JSON.parse(JSON.stringify({ ...shown, areas: [] })) } satisfies Message);
  });
}
