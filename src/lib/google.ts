import type { ISO, Item } from '../types';
import { fromMinutes, toISO } from './dates';

/* Google's calendar, as the Android app reads it from the phone (CalendarFeed.java). It only comes in:
   nothing here writes to Google. What is added to an event here is an ordinary item with a `google` key,
   and this puts the two together. Nothing here knows about the phone, the account or the screen. */

export interface FeedEvent {
  /** The event's id at Google; for one of a repeating series, followed by @ and the time it was first set for. */
  key: string;
  title: string;
  /** Its calendar, as a place in `calendars`. */
  cal: number;
  /** With an hour: from and to, in milliseconds. */
  at?: number;
  end?: number;
  /** All day: first and last day. */
  day?: ISO;
  last?: ISO;
  where?: string;
  details?: string;
  color?: string;
}

export interface Feed {
  /** Turned off on the phone. */
  off?: boolean;
  /** The days it covers, `to` not included. */
  from: ISO;
  to: ISO;
  calendars: { name: string; color: string }[];
  events: FeedEvent[];
}

const DAY = 24 * 60;
const isDay = (x: unknown): x is ISO => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x);
const text = (x: unknown) => (typeof x === 'string' && x ? x : undefined);
const color = (x: unknown) => (typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x) ? x : undefined);

/** Takes only what makes sense: it was written by another program, maybe an older or newer one. */
export function readFeed(x: unknown): Feed | null {
  const f = x as Partial<Feed> | null;
  if (!f || typeof f !== 'object') return null;
  if (f.off) return { off: true, from: '', to: '', calendars: [], events: [] };
  if (!isDay(f.from) || !isDay(f.to) || !Array.isArray(f.calendars) || !Array.isArray(f.events)) return null;
  return {
    from: f.from, to: f.to,
    calendars: f.calendars.map((c) => ({ name: text(c?.name) ?? '', color: color(c?.color) ?? '#5f7d84' })),
    events: f.events.flatMap((e): FeedEvent[] => {
      if (!e || !text(e.key)) return [];
      const about = { key: e.key, title: text(e.title) ?? 'بلا عنوان', cal: Number(e.cal) || 0, where: text(e.where), details: text(e.details), color: color(e.color) };
      if (isDay(e.day)) return [{ ...about, day: e.day, last: isDay(e.last) && e.last > e.day ? e.last : e.day }];
      return Number.isFinite(e.at) ? [{ ...about, at: e.at, end: Math.max(e.at!, Number(e.end) || 0) }] : [];
    }),
  };
}

/** One event as an item, at this device's own clock. */
function toItem(e: FeedEvent, f: Feed): Item {
  const cal = f.calendars[e.cal];
  const item: Item = {
    id: `g:${e.key}`, kind: 'event', title: e.title, order: 0, google: e.key,
    source: { calendar: cal?.name ?? '', color: e.color ?? cal?.color, where: e.where, details: e.details },
  };
  if (e.at === undefined) return { ...item, date: e.day, until: e.last! > e.day! ? e.last : undefined };
  const start = new Date(e.at);
  const minutes = Math.round((e.end! - e.at) / 60_000);
  const date = toISO(start);
  const last = toISO(new Date(Math.max(e.at, e.end! - 1)));
  return {
    ...item, date, time: fromMinutes(start.getHours() * 60 + start.getMinutes()), minutes: minutes || undefined,
    // Past midnight is still one evening; a day or longer covers its days.
    until: minutes >= DAY && last > date ? last : undefined,
  };
}

/** «abc@1735…» belongs to the series «abc». */
export const seriesOf = (key: string): string | null => { const at = key.lastIndexOf('@'); return at > 0 ? key.slice(0, at) : null; };

/** Everything to show: what was written here, and Google's events with whatever was added to them. */
export function withGoogle(items: Item[], feed: Feed | null): Item[] {
  const added = items.filter((i) => i.google);
  if (!feed) return items; // nothing has come yet: what was added shows on its last known day
  const own = added.length ? items.filter((i) => !i.google) : items;
  if (feed.off) return own;
  const events = feed.events.map((e) => toItem(e, feed));
  const byKey = new Map(events.map((e) => [e.google!, e]));
  const matched = new Map<Item, Item>(); // event → what was added to it
  const lost: Item[] = [];
  for (const row of added) {
    const e = byKey.get(row.google!);
    if (e && !matched.has(e)) matched.set(e, row);
    else lost.push(row);
  }
  const far: Item[] = [];
  for (const row of lost) {
    const e = events.find((x) => !matched.has(x) && x.date === row.date && (
      // Google gave it its real id only after the phone had sent it,
      (x.title === row.title && x.time === row.time)
      // or the hour of the whole series was changed.
      || (seriesOf(row.google!) !== null && seriesOf(x.google!) === seriesOf(row.google!))
    ));
    if (e) matched.set(e, row);
    else if (row.date && (row.date < feed.from || row.date >= feed.to)) far.push(row); // too far for the phone to have looked
    // Otherwise it was deleted at Google. The row stays, should it come back.
  }
  return [...own, ...events.map((e) => { const row = matched.get(e); return row ? { ...row, time: undefined, minutes: undefined, until: undefined, ...e, id: row.id } : e; }), ...far];
}

/** A series once only: its next time, or the last one when it is over. */
export function onceEach(items: Item[], today: ISO): Item[] {
  const best = new Map<string, Item>();
  const ahead = (i: Item) => (i.until ?? i.date ?? '') >= today;
  for (const i of items) {
    const s = i.google && seriesOf(i.google);
    if (!s) continue;
    const b = best.get(s);
    if (!b || (ahead(i) ? !ahead(b) || i.date! < b.date! : !ahead(b) && i.date! > b.date!)) best.set(s, i);
  }
  return items.filter((i) => { const s = i.google && seriesOf(i.google); return !s || best.get(s) === i || i.countdown; });
}

/** What can be added here to an event of Google's. */
const ADDED = ['notes', 'photos', 'countdown', 'areaId', 'projectId', 'goalId', 'alerts'] as const;

/** The row that keeps it: the additions, and where the event was, for when Google's copy is not at hand. Null once nothing is left. */
export function rowFor(event: Item, change: Partial<Item>): Item | null {
  const { source: _source, ...row } = { ...event, ...change };
  if (!row.alerts?.length) delete row.alerts; // none is what it has anyway
  return ADDED.some((k) => row[k] !== undefined) ? row : null;
}
