// What a feed had loaded when its page was left, for the back button to find it again: loaded from its start, it would
// be too short to go back to the card that was opened. One feed per history entry, named in the history state: a link
// to the page is a new entry, so a new feed. In memory only: a reloaded page starts over.
export type FeedSnapshot<Item> = {
  // which feed: its type, address and language
  feed: string;
  items: Item[];
  paginationToken: string | undefined;
  endOfFeed: boolean;
  // of the feed in the window, when left
  top: number;
};

const STATE_KEY = 'c2cFeed';
// the last feeds left
const MAX_SNAPSHOTS = 5;

const snapshots = new Map<string, FeedSnapshot<unknown>>();

// the name of the current history entry, given on the first call. The router keeps the state it finds
export function feedHistoryEntry(): string {
  const known = window.history.state?.[STATE_KEY] as string | undefined;
  if (known) {
    return known;
  }
  const entry = `${Date.now()}-${Math.random()}`;
  window.history.replaceState({ ...window.history.state, [STATE_KEY]: entry }, '');
  return entry;
}

export const isCurrentEntry = (entry: string) => window.history.state?.[STATE_KEY] === entry;

export function saveFeed<Item>(entry: string, snapshot: FeedSnapshot<Item>) {
  snapshots.delete(entry);
  snapshots.set(entry, snapshot);
  if (snapshots.size > MAX_SNAPSHOTS) {
    snapshots.delete(snapshots.keys().next().value!);
  }
}

// once: the feed goes on from there
export function takeFeed<Item>(entry: string, feed: string): FeedSnapshot<Item> | undefined {
  const snapshot = snapshots.get(entry) as FeedSnapshot<Item> | undefined;
  snapshots.delete(entry);
  return snapshot?.feed === feed ? snapshot : undefined;
}
