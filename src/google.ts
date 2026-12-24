import { create } from 'zustand';
import type { Data, Item } from './types';
import { box } from './lib/box';
import { readFeed, rowFor, withGoogle, type Feed } from './lib/google';
import { onPhone } from './native';
import type { PhoneCalendar } from './phone';
import { useStore } from './store';

/* Google's calendar on this device: read straight from the phone in the Android app, from the account elsewhere. */

interface FeedState {
  feed: Feed | null;
  /** When it last changed, as far as this device knows. */
  at: number | null;
  /** The Android side: 'old' is an app from before it could read the calendar. Null in a browser, or not asked yet. */
  phone: PhoneCalendar | 'old' | null;
}
export const useFeed = create<FeedState>(() => ({ feed: null, at: null, phone: null }));

const COPY = 'google';
let last = ''; // the feed as text, to tell a change from the same thing again

function take(raw: unknown, at: number, keep = true) {
  const feed = readFeed(raw);
  if (!feed) return;
  const now = JSON.stringify(feed);
  if (now === last) return;
  last = now;
  useFeed.setState({ feed, at });
  if (keep) void box.set('copies', COPY, { raw, at }).catch(() => {}); // only so the next opening does not start empty
}

const fromHere = () => { const { phone } = useFeed.getState(); return phone !== null && phone !== 'old' && phone.on; };

/** What another device sent to the account. The phone that reads its own calendar knows better. */
export function takeFromAccount(raw: unknown, at: number) {
  if (!fromHere()) take(raw, at);
}

/** Shows what the Android side answered. */
function show(phone: PhoneCalendar) {
  useFeed.setState({ phone });
  if (phone.feed) take(JSON.parse(phone.feed), Date.now());
}

type Ask = 'calendar' | 'calendarOn' | 'calendarOff' | 'appSettings';
/** Asks the Android side; every answer is the whole state. */
export async function askPhone(what: Ask = 'calendar') {
  try {
    const { Phone } = await import('./phone');
    show(await Phone[what]());
  } catch {
    // Only an app without these methods refuses them; the site is always newer than it.
    if (!useFeed.getState().phone) useFeed.setState({ phone: 'old' });
  }
}
export async function pickCalendar(id: string, on: boolean) {
  show(await (await import('./phone')).Phone.calendarPick({ id, on }));
}

export async function startFeed() {
  const copy = await box.get<{ raw: unknown; at: number }>('copies', COPY).catch(() => undefined);
  if (copy && !last) take(copy.raw, copy.at, false);
  if (!onPhone) return;
  void askPhone();
  // Back from Google's own app, where something may have been added.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void askPhone(); });
}

/** Signing out leaves nothing of the calendar on the device. */
export async function forgetFeed() {
  if (fromHere()) await askPhone('calendarOff');
  last = '';
  useFeed.setState({ feed: null, at: null });
  await box.del('copies', COPY).catch(() => {});
}

/* ---------- the two together ---------- */

let memo: { items: Item[]; feed: Feed | null; all: Item[] } | null = null;
function together(items: Item[], feed: Feed | null): Item[] {
  if (memo?.items !== items || memo.feed !== feed) memo = { items, feed, all: withGoogle(items, feed) };
  return memo.all;
}

/** Every item to show: ours and Google's. */
export function useItems(): Item[] {
  const items = useStore((s) => s.items);
  return together(items, useFeed((s) => s.feed));
}
/** The same for a whole planner, outside the screens. */
export const complete = <T extends Pick<Data, 'items'>>(d: T): T => ({ ...d, items: withGoogle(d.items, useFeed.getState().feed) });

/** Changes an item, wherever it is from. What is added to an event of Google's is kept here, never sent there. */
export function saveItem(item: Item, change: Partial<Item>) {
  const { items } = useStore.getState();
  if (!item.google) { useStore.getState().patch('items', item.id, change); return; }
  const row = rowFor(item, change);
  const rest = items.filter((i) => i.id !== item.id);
  useStore.setState({ items: row ? (rest.length < items.length ? items.map((i) => (i.id === item.id ? row : i)) : [...items, row]) : rest });
}
