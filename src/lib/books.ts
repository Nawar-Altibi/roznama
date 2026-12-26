import type { Book, Books, ISO, Line, Photo } from '../types';
import { addDays, diffDays, yearOf } from './dates';
import { clean, join, joinRows } from './sync';

/* Books without the screen or Firebase: how far each one is, how much was read, and joining two copies. */

/** What a spine has room for: the name before its colon, and no more words than two lines take. */
export function onSpine(title: string): string {
  const name = title.split(/\s*[:؛(]/)[0].trim() || title.trim();
  const room = /[a-z]/i.test(name) ? 20 : 28; // Latin letters are wider
  if (name.length <= room) return name;
  const cut = name.slice(0, room);
  return `${cut.includes(' ') ? cut.slice(0, cut.lastIndexOf(' ')) : cut}…`;
}

export const NO_BOOKS: Books = { books: [], aims: {} };
/** Days a book can still be taken back after it was thrown away. */
export const KEEP = 30;

/** Read or listened to a little each day: how far it was by the end of each one. */
type Logged = Pick<Book, 'log' | 'begin'>;

const daysOf = (b: Pick<Book, 'log'>): ISO[] => Object.keys(b.log).sort();
/** The page it is on. */
export const pageOf = (b: Logged): number => { const last = daysOf(b).at(-1); return last ? b.log[last] : b.begin ?? 0; };
export const lastRead = (b: Pick<Book, 'log'>): ISO | undefined => daysOf(b).at(-1);
/** The first day it was read here. */
export const firstRead = (b: Pick<Book, 'log'>): ISO | undefined => daysOf(b)[0];
/** How far it is, from 0 to 1, or null when nobody said how long it is. */
export const farIn = (b: Book): number | null => (b.state === 'done' ? 1 : b.pages ? Math.min(1, pageOf(b) / b.pages) : null);

/** Pages of it read on one day. */
export function readOn(b: Logged, day: ISO): number {
  if (!(day in b.log)) return 0;
  const before = daysOf(b).filter((d) => d < day).at(-1);
  return Math.max(0, b.log[day] - (before ? b.log[before] : b.begin ?? 0));
}
export const readBetween = (books: Logged[], from: ISO, to: ISO): number =>
  books.reduce((sum, b) => sum + daysOf(b).reduce((n, d) => (d >= from && d <= to ? n + readOn(b, d) : n), 0), 0);

/** Days in a row with something read. A today not read yet does not break it. */
export function readingRun(books: Logged[], today: ISO): number {
  const days = new Set(books.flatMap((b) => daysOf(b).filter((d) => readOn(b, d) > 0)));
  let n = 0;
  for (let d = days.has(today) ? today : addDays(today, -1); days.has(d); d = addDays(d, -1)) n++;
  return n;
}

/** The day it would end at the speed of the last two weeks. Null when there is too little to go by. */
export function endOf(b: Book, today: ISO): ISO | null {
  const page = pageOf(b);
  if (b.state !== 'now' || !b.pages || page >= b.pages) return null;
  const from = [addDays(today, -13), firstRead(b) ?? today].sort().at(-1)!;
  const days = daysOf(b).filter((d) => d >= from && readOn(b, d) > 0);
  if (days.length < 2) return null;
  const speed = readBetween([b], from, today) / (diffDays(from, today) + 1);
  const left = Math.ceil((b.pages - page) / speed);
  return left <= 365 ? addDays(today, left) : null;
}

export const doneIn = (books: Book[], year: number): Book[] =>
  books.filter((b) => !b.gone && b.state === 'done' && b.finished && yearOf(b.finished) === year).sort((a, b) => a.finished!.localeCompare(b.finished!) || a.order - b.order);

/** What was thrown away long ago goes for good. */
export const tidyBooks = (d: Books, today: ISO): Books => ({ ...d, books: d.books.filter((b) => !b.gone || b.gone > addDays(today, -KEEP)) });

const isMap = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
/** Only what is kept, or null when it is not books at all. */
export function readBooks(x: unknown): Books | null {
  const d = x as Books | null;
  if (!isMap(d) || !Array.isArray(d.books) || !isMap(d.aims)) return null;
  const ok = d.books.every((b) => b && typeof b.id === 'string' && typeof b.title === 'string' && typeof b.order === 'number' && typeof b.color === 'number'
    && ['now', 'next', 'done', 'left'].includes(b.state) && isMap(b.log) && Object.values(b.log).every((n) => typeof n === 'number'));
  return ok && Object.values(d.aims).every((n) => typeof n === 'number') ? clean({ books: d.books, aims: d.aims }) : null;
}

interface Kept { id: string; cover?: Photo; thoughts?: string; gone?: ISO; log?: Record<ISO, number> }
/** Rows of two copies against the last one both had. Whatever only one side changed is kept, and so are words written on both. */
export function joinKept<T extends Kept>(base: T[], mine: T[], theirs: T[], lead: 'mine' | 'theirs', name: string): T[] {
  const [b, m, t] = [base, mine, theirs].map((rows) => new Map(rows.map((x) => [x.id, x])));
  return (joinRows(base, mine, theirs, lead, [name]) as unknown as T[]).map((x) => {
    const [was, a, c] = [b.get(x.id), m.get(x.id), t.get(x.id)];
    if (!a || !c) return x;
    const one = { ...x };
    // A picture is one thing: its size goes with it.
    one.cover = [a, c].find((y) => y.cover?.id === x.cover?.id)?.cover;
    const [p, q] = [a.thoughts ?? '', c.thoughts ?? ''];
    if (p !== q && p !== (was?.thoughts ?? '') && q !== (was?.thoughts ?? '')) one.thoughts = p.includes(q) ? p : q.includes(p) ? q : `${p}\n\n${q}`;
    // Thrown away on one side and read on the other: it stays.
    const log = (a.gone ? c : a).log ?? {};
    if (!!a.gone !== !!c.gone && !was?.gone && Object.keys(log).some((d) => log[d] !== was?.log?.[d])) delete one.gone;
    return one;
  });
}
export function joinBooks(base: Books, mine: Books, theirs: Books, lead: 'mine' | 'theirs' = 'mine'): Books {
  const books = joinKept(base.books, mine.books, theirs.books, lead, 'books');
  return clean({ books, aims: join(base.aims, mine.aims, theirs.aims, lead, ['aims']) as Books['aims'] });
}

export const inPages = (lines: Line[]): Line[] => [...lines].sort((a, b) => (a.page ?? 1e6) - (b.page ?? 1e6));

/** Digits of either kind as 0-9. */
export const latin = (text: string): string => text.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
/** A number typed with either kind of digits, or null. */
export function toCount(text: string): number | null {
  const n = Number(latin(text).replace(/\D/g, '') || NaN);
  return Number.isFinite(n) ? Math.min(n, 20_000) : null;
}
