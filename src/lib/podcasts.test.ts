import { expect, it } from 'vitest';
import type { Episode, Podcasts, Show } from '../types';
import { readBetween, readingRun } from './books';
import { clock, hear, heardOnes, joinPodcasts, linkAt, live, minuteOf, NO_PODCASTS, reached, readPodcasts, reopen, changed, tidyPodcasts, toClock } from './podcasts';
import { artAt, linkIn, placeOf, plain, readFinds, videoOf } from './podcatalog';

const ep = (id: string, more: Partial<Episode> = {}): Episode => ({ id, title: id, state: 'now', log: {}, order: 1, ...more });
const show = (id: string, more: Partial<Show> = {}): Show => ({ id, title: id, color: 0, order: 1, ...more });
const all = (episodes: Episode[], shows: Show[] = []): Podcasts => ({ shows, episodes });

it('counts what was heard each day, and to the end on the day it was finished', () => {
  const a = reached(reached(ep('a', { minutes: 144 }), 30, '2026-12-24'), 72, '2026-12-25');
  expect([a.state, minuteOf(a)]).toEqual(['now', 72]);
  const done = hear(a, '2026-12-26');
  expect([done.state, done.heard, minuteOf(done)]).toEqual(['done', '2026-12-26', 144]);
  expect(readBetween([done], '2026-12-25', '2026-12-26')).toBe(114);
  expect(readingRun([done], '2026-12-26')).toBe(3);
  // The last minute finishes it.
  expect(reached(a, 150, '2026-12-26')).toEqual(done);
});

it('moves the day it was heard, and leaves some time ago out of every week', () => {
  const done = hear(ep('a', { minutes: 60, log: { '2026-12-20': 10 } }), '2026-12-26');
  const moved = hear(done, '2026-12-22');
  expect(moved.log).toEqual({ '2026-12-20': 10, '2026-12-22': 60 });
  const ago = hear(done);
  expect([ago.state, ago.heard, readBetween([ago], '2026-12-21', '2026-12-31')]).toEqual(['done', undefined, 0]);
  expect(reopen(done, 'now')).toMatchObject({ state: 'now', heard: undefined, log: { '2026-12-20': 10 } });
});

it('takes a length learned later, and keeps what was heard when none is known', () => {
  const done = hear(ep('a', { log: { '2026-12-26': 25 } }), '2026-12-26');
  expect(done.log).toEqual({ '2026-12-26': 25 });
  expect(changed(done, { minutes: 50 }).log).toEqual({ '2026-12-26': 50 });
  expect(changed(changed(done, { minutes: 50 }), { minutes: 40 }).log).toEqual({ '2026-12-26': 40 });
});

it('reads a place in it the ways people write one', () => {
  expect(toClock('٧٢')).toBe(72);
  expect(toClock('1:12')).toBe(72);
  expect(toClock('1.12', 144)).toBe(72);
  expect(toClock('1:12:30')).toBe(72);
  expect(toClock('45:20')).toBe(45);
  expect(toClock('12:30', 50)).toBe(12);
  expect(toClock('1:12', 40)).toBe(1); // it is not that long, so a minute and some seconds
  expect(toClock('500', 144)).toBe(144);
  expect(toClock('شي')).toBeNull();
  expect([clock(45), clock(72), clock(120)]).toEqual(['٤٥', '١:١٢', '٢:٠٠']);
});

it('lists the latest heard first, and those of a thrown show nowhere', () => {
  expect(heardOnes([ep('ago', { state: 'done' }), ep('b', { state: 'done', heard: '2026-12-01' }), ep('c', { state: 'done', heard: '2026-12-09' }), ep('d')]).map((e) => e.id)).toEqual(['c', 'b', 'ago']);
  const d = all([ep('a', { showId: 's' }), ep('b', { showId: 'x' }), ep('c'), ep('d', { gone: '2026-12-20' })], [show('s', { gone: '2026-12-20' }), show('x')]);
  expect(live(d)).toEqual({ shows: [show('x')], episodes: [ep('b', { showId: 'x' }), ep('c')] });
});

it('drops what was thrown away a month ago, with the episodes of a show', () => {
  const d = all([ep('a', { showId: 's' }), ep('b', { showId: 'lost' }), ep('c', { gone: '2026-11-01' }), ep('d', { gone: '2026-12-20' })], [show('s', { gone: '2026-11-01' })]);
  expect(tidyPodcasts(d, '2026-12-26').episodes.map((e) => [e.id, e.showId])).toEqual([['b', undefined], ['d', undefined]]);
  expect(tidyPodcasts(d, '2026-12-26').shows).toEqual([]);
});

it('joins two devices: both episodes, the further minute, and moments written on each', () => {
  const base = all([ep('a', { log: { '2026-12-26': 10 }, lines: [] })], [show('s')]);
  const mine = all([ep('a', { log: { '2026-12-26': 30 }, lines: [{ id: '1', text: 'x' }] }), ep('b')], [show('s')]);
  const theirs = all([ep('a', { log: { '2026-12-26': 20 }, lines: [{ id: '2', text: 'y', at: 5 }] }), ep('c')], [show('s', { cover: { id: 'p', w: 1, h: 1 } })]);
  const j = joinPodcasts(base, mine, theirs);
  expect(j.episodes.map((e) => e.id).sort()).toEqual(['a', 'b', 'c']);
  expect(minuteOf(j.episodes.find((e) => e.id === 'a')!)).toBe(30);
  expect(j.episodes.find((e) => e.id === 'a')!.lines).toHaveLength(2);
  expect(j.shows[0].cover?.id).toBe('p');
  // The same one added on both is one, because its id is the catalogue's.
  expect(joinPodcasts(NO_PODCASTS, all([ep('apple-1')]), all([ep('apple-1')])).episodes).toHaveLength(1);
  // Thrown away here and listened to there: it stays.
  expect(joinPodcasts(base, all([ep('a', { log: { '2026-12-26': 10 }, lines: [], gone: '2026-12-26' })], [show('s')]), theirs).episodes[0].gone).toBeUndefined();
});

it('takes no file that is not podcasts, and no address that runs', () => {
  expect(readPodcasts({ shows: [], episodes: [{ id: 'a' }] })).toBeNull();
  expect(readPodcasts({ notes: [] })).toBeNull();
  // eslint-disable-next-line no-script-url
  expect(readPodcasts(all([ep('a', { link: 'javascript:alert(1)' })]))!.episodes[0].link).toBeUndefined();
});

it("reads Apple's answer: hours in milliseconds, and nothing it does not know", () => {
  const f = readFinds({ results: [
    { kind: 'podcast', collectionId: 985515827, collectionName: 'فنجان', artistName: 'ثمانية', artworkUrl600: 'https://is1-ssl.mzstatic.com/a/600x600bb.jpg', trackTimeMillis: 6730 },
    { kind: 'podcast-episode', trackId: 1000693880174, trackName: ' كيف تفهم نفسك ', collectionId: 985515827, collectionName: 'فنجان', trackTimeMillis: 8690000, releaseDate: '2025-02-12T03:00:16Z', trackViewUrl: 'https://podcasts.apple.com/sa/podcast/x/id985515827?i=1000693880174&uo=4' },
    { kind: 'song', collectionId: 5 }, null,
  ] });
  expect(f.shows).toEqual([{ id: 'apple-985515827', title: 'فنجان', by: 'ثمانية', art: 'https://is1-ssl.mzstatic.com/a/600x600bb.jpg' }]);
  expect(f.episodes).toEqual([{ id: 'apple-1000693880174', title: 'كيف تفهم نفسك', minutes: 145, out: '2025-02-12', link: 'https://podcasts.apple.com/sa/podcast/x/id985515827?i=1000693880174', show: { id: 'apple-985515827', title: 'فنجان' } }]);
  expect(readFinds('x')).toEqual({ shows: [], episodes: [] });
  expect(artAt(f.shows[0].art!, 120)).toBe('https://is1-ssl.mzstatic.com/a/120x120bb.jpg');
});

it('finds the link in what a phone shares, and the video in any form of it', () => {
  expect(linkIn('اسمع هي http://youtu.be/dQw4w9WgXcQ?si=abc حلوة')).toBe('https://youtu.be/dQw4w9WgXcQ');
  expect(linkIn('فنجان')).toBeUndefined();
  expect(plain('https://open.spotify.com/episode/4x?si=1&utm_source=copy-link')).toBe('https://open.spotify.com/episode/4x');
  for (const l of ['https://youtu.be/dQw4w9WgXcQ', 'https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=5', 'https://www.youtube.com/live/dQw4w9WgXcQ']) expect(videoOf(l)).toBe('dQw4w9WgXcQ');
  expect(videoOf('https://www.youtube.com/@thmanyah')).toBeUndefined();
  expect(videoOf('https://notyoutube.com/watch?v=dQw4w9WgXcQ')).toBeUndefined();
  expect(linkAt('https://www.youtube.com/watch?v=dQw4w9WgXcQ', 72)).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=4320s');
  expect(linkAt('https://open.spotify.com/episode/4x', 72)).toBe('https://open.spotify.com/episode/4x');
  expect([placeOf('https://youtu.be/x'), placeOf('https://podcasts.apple.com/x'), placeOf('https://thmanyah.com/x')]).toEqual(['يوتيوب', 'Apple Podcasts', 'thmanyah.com']);
});
