import type { Book } from './types';
import { aside } from './aside';
import { joinBooks, NO_BOOKS, readBooks, tidyBooks } from './lib/books';
import { todayISO } from './lib/dates';
import { reorder } from './lib/plan';

export const books = aside({ name: 'books', none: NO_BOOKS, read: readBooks, join: joinBooks, tidy: tidyBooks, full: 'ما انحفظ آخر تعديل بكتبك، ما ضل مساحة على هالجهاز.' });
export const useBooks = books.use;
const { set } = books;

export function addBook(book: Pick<Book, 'title' | 'state'> & Partial<Book>): string {
  const id = crypto.randomUUID();
  // The colours go round, so two books side by side on the shelf are not the same.
  set((s) => ({ books: [...s.books, { log: {}, color: s.books.length % 6, ...book, id, order: Date.now() }] }));
  return id;
}
export const setBook = (id: string, change: Partial<Book>) => set((s) => ({ books: s.books.map((b) => (b.id === id ? { ...b, ...change } : b)) }));
/** Notes the page reached today. */
export const reach = (id: string, page: number) =>
  set((s) => ({ books: s.books.map((b) => (b.id === id ? { ...b, log: { ...b.log, [todayISO()]: page } } : b)) }));
/** Moves it to another place in its life. Finishing it takes it to its last page, today. */
export const moveBook = (id: string, state: Book['state']) => set((s) => ({
  books: s.books.map((b) => {
    if (b.id !== id || b.state === state) return b;
    if (state !== 'done') return { ...b, state, finished: undefined };
    const today = todayISO();
    return { ...b, state, finished: today, log: b.state === 'now' && b.pages ? { ...b.log, [today]: b.pages } : b.log };
  }),
}));
export const arrangeBooks = (ids: string[]) => set((s) => ({ books: reorder(s.books, ids) }));
export const setAim = (year: number, n: number | undefined) => set((s) => {
  const { [year]: _, ...rest } = s.aims;
  return { aims: n ? { ...rest, [year]: n } : rest };
});
