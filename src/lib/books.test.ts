import { expect, it } from 'vitest';
import type { Book, Books } from '../types';
import { doneIn, endOf, farIn, joinBooks, lastRead, NO_BOOKS, onSpine, pageOf, readBetween, readBooks, readingRun, readOn, tidyBooks, toCount } from './books';
import { better, readFound } from './openlibrary';

const book = (id: string, more: Partial<Book> = {}): Book => ({ id, title: id, color: 0, state: 'now', log: {}, order: 1, ...more });
const all = (books: Book[], aims: Books['aims'] = {}): Books => ({ books, aims });

it('knows the page it is on, and what was read each day', () => {
  const b = book('a', { begin: 40, pages: 200, log: { '2026-12-24': 60, '2026-12-22': 50, '2026-12-26': 55 } });
  expect([pageOf(b), lastRead(b), farIn(b)]).toEqual([55, '2026-12-26', 0.275]);
  expect(readOn(b, '2026-12-22')).toBe(10); // what was read before it was added is not that day's
  expect(readOn(b, '2026-12-24')).toBe(10);
  expect(readOn(b, '2026-12-26')).toBe(0); // put right downwards
  expect(readOn(b, '2026-12-25')).toBe(0);
  expect(readBetween([b, book('c', { log: { '2026-12-24': 7 } })], '2026-12-23', '2026-12-26')).toBe(17);
  expect(pageOf(book('n', { begin: 12 }))).toBe(12);
  expect(farIn(book('n'))).toBeNull();
});

it('counts days in a row across books, and lets today wait', () => {
  const a = book('a', { log: { '2026-12-23': 5, '2026-12-25': 9 } });
  const b = book('b', { log: { '2026-12-24': 5 } });
  expect(readingRun([a, b], '2026-12-26')).toBe(3);
  expect(readingRun([a, b], '2026-12-27')).toBe(0);
  expect(readingRun([], '2026-12-26')).toBe(0);
});

it('says when it would end, once there is enough to go by', () => {
  expect(endOf(book('a', { pages: 100, log: { '2026-12-26': 10 } }), '2026-12-26')).toBeNull();
  // 40 pages over the four days since it was begun: ten a day, sixty to go.
  expect(endOf(book('a', { pages: 100, log: { '2026-12-23': 20, '2026-12-25': 40 } }), '2026-12-26')).toBe('2027-01-01');
  expect(endOf(book('a', { pages: 5000, log: { '2026-12-23': 1, '2026-12-25': 2 } }), '2026-12-26')).toBeNull();
  expect(endOf(book('a', { state: 'left', pages: 100, log: { '2026-12-23': 20, '2026-12-25': 40 } }), '2026-12-26')).toBeNull();
});

it('puts on the shelf what was finished that year', () => {
  const rows = [book('b', { state: 'done', finished: '2026-05-02' }), book('a', { state: 'done', finished: '2026-01-02' }), book('c', { state: 'done', finished: '2025-12-31' }), book('d'), book('e', { state: 'done', finished: '2026-03-01', gone: '2026-12-01' })];
  expect(doneIn(rows, 2026).map((b) => b.id)).toEqual(['a', 'b']);
});

it('reads only what is books', () => {
  expect(readBooks({ ...all([book('a')], { 2026: 12 }), owner: 'x', rev: 'y' })).toEqual(all([book('a')], { 2026: 12 }));
  for (const bad of [null, 1, {}, { books: [] }, all([{ ...book('a'), state: 'x' as 'now' }]), all([{ ...book('a'), log: { d: 'x' as unknown as number } }]), all([], { 2026: 'x' as unknown as number })]) expect(readBooks(bad)).toBeNull();
  expect(tidyBooks(all([book('a', { gone: '2026-11-20' }), book('b', { gone: '2026-12-20' })]), '2026-12-26').books.map((b) => b.id)).toEqual(['b']);
});

it('keeps what each side changed in a book', () => {
  const base = all([book('a', { log: { '2026-12-24': 10 }, cover: { id: 'p', w: 2, h: 3 } }), book('b')], { 2026: 10 });
  const mine = all([book('a', { log: { '2026-12-24': 10, '2026-12-26': 30 }, lines: [{ id: 'x', text: 'س' }], thoughts: 'حلو', cover: { id: 'p', w: 2, h: 3 } }), book('b')], { 2026: 12 });
  const theirs = all([book('a', { log: { '2026-12-24': 10, '2026-12-26': 42, '2026-12-25': 20 }, lines: [{ id: 'y', text: 'ص', page: 4 }], thoughts: 'طويل', cover: { id: 'q', w: 2, h: 9 }, stars: 4 })], { 2026: 10, 2027: 20 });
  const out = joinBooks(base, mine, theirs);
  expect(out.books).toHaveLength(1); // b was deleted there
  expect(out.books[0]).toMatchObject({ log: { '2026-12-24': 10, '2026-12-25': 20, '2026-12-26': 42 }, stars: 4, thoughts: 'حلو\n\nطويل', cover: { id: 'q', w: 2, h: 9 } });
  expect(out.books[0].lines!.map((l) => l.id).toSorted()).toEqual(['x', 'y']);
  expect(out.aims).toEqual({ 2026: 12, 2027: 20 });
  // Thrown away here, read on there: it stays.
  expect(joinBooks(all([book('a')]), all([book('a', { gone: '2026-12-26' })]), all([book('a', { log: { '2026-12-26': 5 } })])).books[0].gone).toBeUndefined();
  // A page put right downwards on one side only is not taken back up by the other.
  const at = (n: number) => all([book('a', { log: { '2026-12-26': n } })]);
  expect(joinBooks(at(95), at(59), at(95)).books[0].log).toEqual({ '2026-12-26': 59 });
  expect(joinBooks(at(95), at(95), at(59)).books[0].log).toEqual({ '2026-12-26': 59 });
  expect(joinBooks(NO_BOOKS, NO_BOOKS, theirs, 'theirs')).toEqual(theirs);
});

it('writes on a spine what fits it', () => {
  expect(['مدن الملح: التيه', 'رأيت رام الله', ': غريب', 'كتاب الحكمة العربية وطرق التفكير الطويلة جداً'].map(onSpine)).toEqual(['مدن الملح', 'رأيت رام الله', ': غريب', 'كتاب الحكمة العربية وطرق…']);
  expect(onSpine('The Seven Habits of Highly Effective People')).toBe('The Seven Habits of…');
});

it('reads numbers in both kinds of digits', () => {
  expect([toCount('١٢٣'), toCount(' 45 '), toCount('٣٠٠ صفحة'), toCount(''), toCount('كذا')]).toEqual([123, 45, 300, null, null]);
});

it('takes from the catalogue what makes sense, and keeps an Arabic title Arabic', () => {
  expect(readFound({ docs: [{ key: '/works/1', title: 'Mawsim', author_name: ['al-Ṭayyib'], number_of_pages_median: 169, cover_i: 5 }, { key: 3 }, null, { key: 'k', title: 't', cover_i: -1 }] }))
    .toEqual([{ key: '/works/1', title: 'Mawsim', author: 'al-Ṭayyib', pages: 169, cover: 5 }, { key: 'k', title: 't', author: undefined, pages: undefined, cover: undefined }]);
  expect(readFound('<html>')).toEqual([]);
  expect([better('موسم الهجرة', 'Mawsim al-hijrah'), better('atomic habit', 'Atomic Habits'), better('', 'James Clear'), better('موسم', undefined)]).toEqual(['موسم الهجرة', 'Atomic Habits', 'James Clear', 'موسم']);
});
