import type { ISO } from '../types';
import { fold } from './fold';
import { safeLink } from './podcasts';

/* Where a podcast is looked up: Apple's catalogue, which is free, wants no key and knows the Arabic ones, and for a
   pasted link the page's own card from YouTube or Spotify. What goes there is the words typed, the link pasted or the
   numbers of the shows followed, nothing about the person.
   https://developer.apple.com/library/archive/documentation/AudioVideo/Conceptual/iTuneSearchAPI */

export interface FoundShow {
  id: string;
  title: string;
  by?: string;
  art?: string;
}
export interface FoundEpisode {
  id: string;
  title: string;
  minutes?: number;
  /** The day it came out. */
  out?: ISO;
  link?: string;
  show?: FoundShow;
}
export interface Finds { shows: FoundShow[]; episodes: FoundEpisode[] }

const APPLE = 'https://itunes.apple.com';
const HERE = { media: 'podcast', country: 'SA' }; // the shop whose shelves hold the Arabic ones; the others are there too

async function ask(url: string, signal?: AbortSignal): Promise<unknown> {
  const r = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

const text = (x: unknown, most: number) => (typeof x === 'string' && x.trim() ? x.trim().slice(0, most) : undefined);

/** What Apple answers, read without trusting it. */
export function readFinds(x: unknown): Finds {
  const rows = (x as { results?: unknown } | null)?.results;
  const out: Finds = { shows: [], episodes: [] };
  if (!Array.isArray(rows)) return out;
  for (const r of rows) {
    const [show, title] = [r?.collectionId, text(r?.collectionName, 200)];
    if (typeof show !== 'number') continue;
    if (r.kind === 'podcast' && title) out.shows.push({ id: `apple-${show}`, title, by: text(r.artistName, 120), art: safeLink(r.artworkUrl600) });
    const name = text(r.trackName, 300);
    if (r.kind === 'podcast-episode' && typeof r.trackId === 'number' && name) out.episodes.push({
      id: `apple-${r.trackId}`, title: name,
      minutes: typeof r.trackTimeMillis === 'number' && r.trackTimeMillis > 0 ? Math.max(1, Math.round(r.trackTimeMillis / 60_000)) : undefined,
      out: text(r.releaseDate, 10), link: plain(r.trackViewUrl), show: title ? { id: `apple-${show}`, title } : undefined,
    });
  }
  return out;
}

const search = async (term: string, entity: 'podcast' | 'podcastEpisode', limit: number, signal?: AbortSignal) =>
  readFinds(await ask(`${APPLE}/search?${new URLSearchParams({ term, ...HERE, entity, limit: String(limit) })}`, signal));

export async function findPodcasts(words: string, signal?: AbortSignal): Promise<Finds> {
  const [a, b] = await Promise.all([search(words, 'podcast', 6, signal), search(words, 'podcastEpisode', 12, signal)]);
  return { shows: a.shows.slice(0, 4), episodes: b.episodes };
}

/** The latest episodes of these shows, as many of each. */
export const episodesOf = async (ids: string[], limit: number, signal?: AbortSignal): Promise<Finds> =>
  readFinds(await ask(`${APPLE}/lookup?${new URLSearchParams({ id: ids.map((x) => x.slice(6)).join(','), ...HERE, entity: 'podcastEpisode', limit: String(limit), sort: 'recent' })}`, signal));
export const showOf = async (id: string): Promise<FoundShow | undefined> =>
  readFinds(await ask(`${APPLE}/lookup?${new URLSearchParams({ id: id.slice(6), ...HERE })}`)).shows[0];
export const fromApple = (id: string) => /^apple-\d+$/.test(id);

/** Apple cuts its pictures to any size asked for in their name. */
export const artAt = (art: string, side: number) => art.replace(/\/\d+x\d+(bb)?\.(jpg|png|webp)$/, `/${side}x${side}bb.jpg`);
export async function pictureOf(art: string): Promise<File> {
  const r = await fetch(artAt(art, 400), { credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!r.ok) throw new Error(String(r.status));
  return new File([await r.blob()], 'cover.jpg');
}

/* ---------- a link ---------- */

/** The address without what only follows people around. */
export function plain(link: unknown): string | undefined {
  const safe = safeLink(link);
  if (!safe) return undefined;
  const u = new URL(safe);
  for (const k of [...u.searchParams.keys()]) if (/^(utm_.*|si|feature|pp|uo|fbclid|igsh|context)$/.test(k)) u.searchParams.delete(k);
  return u.href;
}
/** The first address in what was pasted: phones share a sentence with the link at its end. */
export const linkIn = (words: string): string | undefined => plain(words.match(/https?:\/\/[^\s<>"]+/)?.[0].replace(/^http:/, 'https:'));

/** The number of a video in any of the forms its address takes. */
export function videoOf(link: string): string | undefined {
  const u = new URL(link);
  const id = u.hostname === 'youtu.be' ? u.pathname.slice(1) : /(^|\.)youtube\.com$/.test(u.hostname) ? u.searchParams.get('v') ?? u.pathname.match(/^\/(?:live|shorts|embed)\/([^/]+)/)?.[1] : undefined;
  return id && /^[\w-]{11}$/.test(id) ? id : undefined;
}

/** What the link leads to: an episode, or a whole show. A place it does not know still gives the link itself. */
export async function fromLink(link: string, signal?: AbortSignal): Promise<{ episode: FoundEpisode } | { show: FoundShow }> {
  const u = new URL(link);
  const only = { episode: { id: crypto.randomUUID(), title: '', link } };
  const video = videoOf(link);
  if (video) {
    const page = `https://www.youtube.com/watch?v=${video}`;
    const card = (await ask(`https://www.youtube.com/oembed?${new URLSearchParams({ format: 'json', url: page })}`, signal)) as Record<string, unknown>;
    const channel = text(card.author_name, 200);
    let name = safeLink(card.author_url)?.split('/').pop() ?? '';
    try { name = decodeURIComponent(name); } catch { /* as it is */ }
    return { episode: { id: `yt-${video}`, title: text(card.title, 300) ?? '', link: page, show: channel && name ? { id: `yt-${name}`, title: channel, art: `https://i.ytimg.com/vi/${video}/mqdefault.jpg` } : undefined } };
  }
  const apple = /(^|\.)(podcasts|itunes)\.apple\.com$/.test(u.hostname) && u.pathname.match(/\/id(\d+)/)?.[1];
  if (apple) {
    const id = `apple-${apple}`;
    const one = u.searchParams.get('i');
    const { shows, episodes } = await episodesOf([id], one ? 200 : 1, signal);
    const episode = episodes.find((e) => e.id === `apple-${one}`);
    return episode ? { episode: { ...episode, show: shows[0] ?? episode.show } } : shows[0] ? { show: shows[0] } : only;
  }
  const spotify = u.hostname === 'open.spotify.com' && u.pathname.match(/\/episode\/(\w+)/)?.[1];
  if (spotify) {
    const card = (await ask(`https://open.spotify.com/oembed?${new URLSearchParams({ url: link })}`, signal)) as Record<string, unknown>;
    const title = text(card.title, 300) ?? '';
    // Its card names no show and no length. Apple may have the same episode, with both.
    const same = title ? (await search(title, 'podcastEpisode', 5, signal).catch(() => null))?.episodes.find((e) => fold(e.title) === fold(title)) : undefined;
    return { episode: same ? { ...same, link } : { id: `sp-${spotify}`, title, link } };
  }
  return only;
}

/** What the button that opens it is called. */
export function placeOf(link: string): string {
  const h = new URL(link).hostname.replace(/^www\./, '');
  return /(^|\.)youtu(be\.com|\.be)$/.test(h) ? 'يوتيوب' : /(^|\.)spotify\.com$/.test(h) ? 'سبوتيفاي' : /(^|\.)apple\.com$/.test(h) ? 'Apple Podcasts' : h;
}
