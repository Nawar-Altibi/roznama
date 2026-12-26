import type { Episode, Show } from './types';
import { aside } from './aside';
import { todayISO } from './lib/dates';
import { reorder } from './lib/plan';
import type { FoundEpisode, FoundShow } from './lib/podcatalog';
import { changed, hear, joinPodcasts, NO_PODCASTS, reached, readPodcasts, reopen, tidyPodcasts } from './lib/podcasts';

export const podcasts = aside({ name: 'podcasts', none: NO_PODCASTS, read: readPodcasts, join: joinPodcasts, tidy: tidyPodcasts, full: 'ما انحفظ آخر تعديل بالبودكاست، ما ضل مساحة على هالجهاز.' });
export const usePodcasts = podcasts.use;
const { set } = podcasts;

const each = (id: string, f: (e: Episode) => Episode) => set((s) => ({ episodes: s.episodes.map((e) => (e.id === id ? f(e) : e)) }));
export const setEpisode = (id: string, change: Partial<Episode>) => each(id, (e) => changed(e, change));
export const hearIt = (id: string, day?: string) => each(id, (e) => hear(e, day));
export const reopenIt = (id: string, state: 'now' | 'next') => each(id, (e) => reopen(e, state));
export const reach = (id: string, minute: number) => each(id, (e) => reached(e, minute, todayISO()));
export const arrangeEpisodes = (ids: string[]) => set((s) => ({ episodes: reorder(s.episodes, ids) }));
export const setShow = (id: string, change: Partial<Show>) => set((s) => ({ shows: s.shows.map((x) => (x.id === id ? { ...x, ...change } : x)) }));

const showRow = (f: FoundShow, at: number): Show => ({ id: f.id, title: f.title, by: f.by, art: f.art, color: at % 6, order: Date.now() });

/** Follows a show. Returns the way back. */
export function addShow(f: FoundShow): () => void {
  const was = usePodcasts.getState().shows.find((x) => x.id === f.id);
  set((s) => ({ shows: was ? s.shows.map((x) => (x.id === f.id ? { ...x, gone: undefined } : x)) : [...s.shows, showRow(f, s.shows.length)] }));
  return () => set((s) => ({ shows: was ? s.shows.map((x) => (x.id === f.id ? { ...x, gone: was.gone } : x)) : s.episodes.some((e) => e.showId === f.id) ? s.shows : s.shows.filter((x) => x.id !== f.id) }));
}

/** Puts an episode in, in the state it is given, and its show with it when that is not here yet. Returns the way back:
    its own, because the show's picture arrives later and must not hold it here. */
export function addEpisode(f: FoundEpisode, as: (e: Episode) => Episode): () => void {
  const was = usePodcasts.getState().episodes.find((e) => e.id === f.id);
  const undoShow = f.show && addShow(f.show);
  const row = as(was ? { ...was, gone: undefined } : { id: f.id, title: f.title, showId: f.show?.id, minutes: f.minutes, link: f.link, state: 'next', log: {}, order: Date.now() });
  set((s) => ({ episodes: was ? s.episodes.map((e) => (e.id === f.id ? row : e)) : [...s.episodes, row] }));
  return () => {
    set((s) => ({ episodes: was ? s.episodes.map((e) => (e.id === f.id ? was : e)) : s.episodes.filter((e) => e.id !== f.id) }));
    undoShow?.();
  };
}
