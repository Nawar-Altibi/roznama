import type { Episode, ISO, Podcasts, Show } from '../types';
import { joinKept, KEEP, lastRead, latin, pageOf } from './books';
import { addDays, num, yearOf } from './dates';
import { clean } from './sync';

/* Podcasts without the screen or Firebase: how far each episode is, when it was heard, and joining two copies.
   Listening is kept as reading is, a minute for a page, so lib/books.ts counts both. */

export const NO_PODCASTS: Podcasts = { shows: [], episodes: [] };

/** What was not thrown away. A show takes its episodes with it. */
export function live(d: Podcasts): Podcasts {
  const shows = d.shows.filter((s) => !s.gone);
  const lost = new Set(d.shows.filter((s) => s.gone).map((s) => s.id));
  return { shows, episodes: d.episodes.filter((e) => !e.gone && !(e.showId && lost.has(e.showId))) };
}

/* ---------- its life ---------- */

/** One finished on a known day was heard to its end that day, whatever is learned later about how long it is. */
const settle = (e: Episode): Episode => (e.state === 'done' && e.heard && e.minutes ? { ...e, log: { ...e.log, [e.heard]: e.minutes } } : e);
export const changed = (e: Episode, change: Partial<Episode>): Episode => settle({ ...e, ...change });

const before = (e: Episode, day?: ISO) => Object.fromEntries(Object.entries(e.log).filter(([d]) => d !== e.heard && (!day || d < day)));
/** Heard to its end on that day; with no day, some time ago, which no week counts. */
export const hear = (e: Episode, day?: ISO): Episode => settle({ ...e, state: 'done', heard: day, log: e.minutes ? before(e, day) : e.log });
/** Back among those to hear, at the minute it was on before it was finished. */
export const reopen = (e: Episode, state: 'now' | 'next'): Episode => ({ ...e, state, heard: undefined, log: e.state === 'done' && e.minutes ? before(e) : e.log });
/** The minute reached that day. The last one finishes it. */
export const reached = (e: Episode, minute: number, day: ISO): Episode =>
  (e.minutes && minute >= e.minutes ? hear(e, day) : { ...e, state: 'now', heard: undefined, log: { ...e.log, [day]: minute } });

export const byLastHeard = (a: Episode, b: Episode) => (lastRead(b) ?? '').localeCompare(lastRead(a) ?? '') || b.order - a.order;
/** The latest first, and those of some time ago after them. */
export const heardOnes = (episodes: Episode[]): Episode[] =>
  episodes.filter((e) => e.state === 'done').sort((a, b) => (b.heard ?? '').localeCompare(a.heard ?? '') || b.order - a.order);
export const heardIn = (episodes: Episode[], year: number): Episode[] => episodes.filter((e) => e.state === 'done' && e.heard && yearOf(e.heard) === year);

/* ---------- a place in it ---------- */

/** As a player says it: «1:12», or the minutes alone under an hour. */
export const clock = (min: number): string => num(min < 60 ? min : `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`);

/** «72», «1:12», «1:12:30» or «45:20» as minutes. Two numbers are hours and minutes, unless the episode is not that long. */
export function toClock(text: string, length?: number): number | null {
  const [a, b, c] = latin(text).split(/\D+/).filter(Boolean).map(Number);
  if (a === undefined) return null;
  const long = a * 60 + (b ?? 0);
  const min = b === undefined ? a : c !== undefined || (length ? long <= length : a < 5) ? long : a;
  return Math.min(min, length ?? 1440);
}

/** The way to it at the minute it was left, where the place it is on can do that. */
export function linkAt(link: string, minute: number): string {
  const u = new URL(link);
  if (minute > 0 && /(^|\.)youtube\.com$/.test(u.hostname)) u.searchParams.set('t', `${minute * 60}s`);
  return u.href;
}
export const minuteOf = pageOf;

/* ---------- keeping them ---------- */

/** Only a web address may be opened: nothing that runs. */
export const safeLink = (x: unknown): string | undefined => {
  try { const u = new URL(String(x)); return u.protocol === 'https:' ? u.href : undefined; } catch { return undefined; }
};

/** What was thrown away long ago goes for good, and no episode points at a show that is not there. */
export function tidyPodcasts(d: Podcasts, today: ISO): Podcasts {
  const old = (x: { gone?: ISO }) => !!x.gone && x.gone <= addDays(today, -KEEP);
  const lost = new Set(d.shows.filter(old).map((s) => s.id));
  const shows = d.shows.filter((s) => !old(s));
  const have = new Set(shows.map((s) => s.id));
  return { shows, episodes: d.episodes.filter((e) => !old(e) && !(e.showId && lost.has(e.showId))).map((e) => (e.showId && !have.has(e.showId) ? { ...e, showId: undefined } : e)) };
}

const isMap = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
/** Only what is kept, or null when it is not podcasts at all. */
export function readPodcasts(x: unknown): Podcasts | null {
  const d = x as Podcasts | null;
  if (!isMap(d) || !Array.isArray(d.shows) || !Array.isArray(d.episodes)) return null;
  const row = (r: Show | Episode) => r && typeof r.id === 'string' && typeof r.title === 'string' && typeof r.order === 'number';
  const ok = d.shows.every((s) => row(s) && typeof s.color === 'number')
    && d.episodes.every((e) => row(e) && ['now', 'next', 'done'].includes(e.state) && isMap(e.log) && Object.values(e.log).every((n) => typeof n === 'number'));
  // An address from a file is trusted no more than one from the net.
  return ok ? clean({ shows: d.shows.map((s) => ({ ...s, art: safeLink(s.art) })), episodes: d.episodes.map((e) => ({ ...e, link: safeLink(e.link) })) }) : null;
}

export const joinPodcasts = (base: Podcasts, mine: Podcasts, theirs: Podcasts, lead: 'mine' | 'theirs' = 'mine'): Podcasts => clean({
  shows: joinKept(base.shows, mine.shows, theirs.shows, lead, 'shows'),
  episodes: joinKept(base.episodes, mine.episodes, theirs.episodes, lead, 'episodes'),
});
