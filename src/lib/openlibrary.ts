/* Open Library: a free catalogue anyone may ask, with no key. It is asked only when the person presses for it, and
   what goes there is the title and the author, nothing else. https://openlibrary.org/developers/api */

export interface Found {
  key: string;
  title: string;
  author?: string;
  pages?: number;
  /** The number of its cover there. */
  cover?: number;
}

const ask = { credentials: 'omit', referrerPolicy: 'no-referrer' } as const;

/** What it answers, read without trusting it. */
export function readFound(x: unknown): Found[] {
  const docs = (x as { docs?: unknown } | null)?.docs;
  if (!Array.isArray(docs)) return [];
  return docs.flatMap((d) => {
    if (typeof d?.key !== 'string' || typeof d.title !== 'string') return [];
    const n = (v: unknown) => (typeof v === 'number' && v > 0 ? Math.round(v) : undefined);
    return [{ key: d.key, title: d.title.slice(0, 200), author: Array.isArray(d.author_name) ? String(d.author_name[0]).slice(0, 120) : undefined, pages: n(d.number_of_pages_median), cover: n(d.cover_i) }];
  });
}

export async function findBooks(words: string, signal?: AbortSignal): Promise<Found[]> {
  const q = new URLSearchParams({ q: words, limit: '6', fields: 'key,title,author_name,number_of_pages_median,cover_i' });
  const r = await fetch(`https://openlibrary.org/search.json?${q}`, { ...ask, signal });
  if (!r.ok) throw new Error(String(r.status));
  // Those with a cover first: that is what it is asked for.
  return readFound(await r.json()).sort((a, b) => Number(!!b.cover) - Number(!!a.cover)).slice(0, 5);
}

export const coverUrl = (cover: number, size: 'S' | 'M' | 'L') => `https://covers.openlibrary.org/b/id/${cover}-${size}.jpg`;
export async function coverOf(cover: number): Promise<File> {
  const r = await fetch(coverUrl(cover, 'L'), ask);
  if (!r.ok) throw new Error(String(r.status));
  return new File([await r.blob()], 'cover.jpg');
}

const arabic = (s: string) => /[\u0600-\u06FF]/.test(s);
/** Arabic books are often listed there in Latin letters. What was written here in Arabic stays as it was. */
export const better = (here: string, there?: string): string => (there && (!here.trim() || arabic(here) === arabic(there)) ? there : here);
