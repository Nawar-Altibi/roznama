import { expect, it } from 'vitest';
import type { Note, Notes } from '../types';
import { isBlank, joinNotes, linksIn, nameOf, newestFirst, nextInList, NONE, readNotes, tidyNotes } from './notes';
import { eq, pack, unpack } from './sync';

const note = (id: string, more: Partial<Note> = {}): Note => ({ id, text: id, edited: 1, order: 1, ...more });
const all = (notes: Note[], groups: Notes['groups'] = []): Notes => ({ notes, groups });
const group = (id: string) => ({ id, name: id, color: 0, order: 1 });

it('names a note by its title, its first line, or its list', () => {
  expect(nameOf(note('a', { title: 'سفرة', text: 'حجز' }))).toBe('سفرة');
  expect(nameOf(note('a', { text: '\n  أول سطر \nتاني' }))).toBe('أول سطر');
  expect(nameOf(note('a', { text: '', steps: [{ id: 's', title: 'خبز', done: false }] }))).toBe('خبز');
  expect(isBlank(note('a', { title: ' ', text: ' \n ' }))).toBe(true);
});

it('takes a note with only a photo for a note', () => {
  const n = note('a', { text: '', photos: [{ id: 'p', w: 1, h: 1 }] });
  expect([isBlank(n), nameOf(n)]).toEqual([false, 'صورة']);
  expect(readNotes(all([{ ...n, color: 3 }]))!.notes[0]).toMatchObject({ color: 3, photos: [{ id: 'p' }] });
});

it('goes on with a list begun by hand', () => {
  expect(['- خبز', '  • زيت', '١. أول', '9) تاسع', '٩- تاسع'].map(nextInList)).toEqual(['- ', '  • ', '٢. ', '10) ', '١٠- ']);
  expect([nextInList('- '), nextInList('٣. ')]).toEqual(['', '']); // an empty line ends it
  expect(['كلام', '-خبز', '2026-12 موعد', '٣ كيلو', ''].map(nextInList)).toEqual([null, null, null, null, null]);
});

it('finds links, each once and without the full stop after it', () => {
  expect(linksIn('شوف https://a.com/x?y=1. و(https://b.org) وhttps://a.com/x?y=1')).toEqual(['https://a.com/x?y=1', 'https://b.org']);
});

it('puts the last written first', () => {
  expect(newestFirst([note('a'), note('b', { edited: 3 }), note('c', { edited: 2 })]).map((n) => n.id)).toEqual(['b', 'c', 'a']);
});

it('keeps what each side changed', () => {
  const base = all([note('a'), note('b'), note('c')], [group('g')]);
  const mine = all([note('new'), note('a', { text: 'كتبت' }), note('b')], [group('g')]); // c is gone here
  const theirs = all([note('a', { groupId: 'g', pin: true }), note('b', { title: 'اسم' }), note('c')], [{ ...group('g'), name: 'شغل' }]);
  const out = joinNotes(base, mine, theirs);
  expect(out.notes).toEqual([note('new'), note('a', { text: 'كتبت', groupId: 'g', pin: true }), note('b', { title: 'اسم' })]);
  expect(out.groups[0].name).toBe('شغل');
});

it('loses no words when both sides wrote in the same note', () => {
  const out = joinNotes(all([note('a', { text: 'أصل' })]), all([note('a', { text: 'أصل هون', edited: 5 })]), all([note('a', { text: 'أصل هنيك', edited: 9 })]));
  expect(out.notes.map((n) => n.text)).toEqual(['أصل هون', 'أصل هنيك']);
  expect(out.notes[0].id).toBe('a');
  expect(out.notes[1].title).toBe('أصل هنيك (نسخة تانية)');
  // One went on from what the other has: that is not a second copy.
  expect(joinNotes(all([note('a', { text: 'أ' })]), all([note('a', { text: 'أ ب' })]), all([note('a', { text: 'أ ب ج' })])).notes).toEqual([note('a', { text: 'أ ب ج' })]);
});

it('takes a note out of the bin when it was written in elsewhere', () => {
  const base = all([note('a')]);
  const thrown = all([note('a', { gone: '2026-12-26' })]);
  expect(joinNotes(base, thrown, all([note('a', { text: 'أهم' })])).notes[0]).toEqual(note('a', { text: 'أهم' }));
  expect(joinNotes(base, thrown, base).notes[0].gone).toBe('2026-12-26');
});

it('clears what was thrown away a month ago and links to deleted groups', () => {
  const d = tidyNotes(all([note('old', { gone: '2026-11-20' }), note('new', { gone: '2026-12-20' }), note('a', { groupId: 'x' }), note('b', { groupId: 'g' })], [group('g')]), '2026-12-26');
  expect(d.notes.map((n) => [n.id, n.groupId])).toEqual([['new', undefined], ['a', undefined], ['b', 'g']]);
});

it('reads only notes', () => {
  expect(readNotes({ notes: [note('a')], groups: [group('g')], owner: 'x' })).toEqual(all([note('a')], [group('g')]));
  for (const bad of [null, undefined, 3, {}, { notes: [] }, { notes: [{ id: 'a' }], groups: [] }, { notes: [note('a')], groups: [{ id: 'g' }] }]) expect(readNotes(bad)).toBeNull();
});

/** Three devices, one account, random edits and random sync order: they must agree, and no words may be lost. */
it('always settles on one copy with every word in it', () => {
  let seed = 11;
  const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  for (let round = 0; round < 60; round++) {
    let cloud = all([note('0')], [group('g')]);
    const devices = [0, 1, 2].map(() => ({ base: structuredClone(cloud), now: structuredClone(cloud) }));
    const words = new Set<string>();
    const sync = (d: (typeof devices)[0]) => { cloud = joinNotes(d.base, d.now, cloud); d.base = structuredClone(cloud); d.now = structuredClone(cloud); };
    for (let i = 0; i < 50; i++) {
      const d = devices[rnd(3)];
      const any = d.now.notes[rnd(d.now.notes.length)];
      switch (rnd(6)) {
        case 0: words.add(`w${i};`); d.now.notes.unshift(note(`${round}-${i}`, { text: `w${i};` })); break;
        case 1: case 2: words.add(`w${i};`); any.text += `w${i};`; any.edited = i; break;
        case 3: any.pin = !any.pin; break;
        case 4: any.groupId = rnd(2) ? 'g' : undefined; break;
        default: sync(d);
      }
    }
    devices.forEach(sync); devices.forEach(sync);
    for (const d of devices) expect(eq(d.now, cloud)).toBe(true);
    const text = cloud.notes.map((n) => n.text).join(' ');
    for (const w of words) expect(text).toContain(w);
  }
});

it('fits thousands of notes in the one document', async () => {
  // Words made of random letters pack worse than real ones, so this is the hard case.
  let seed = 5;
  const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  const letters = 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي';
  const words = Array.from({ length: 6000 }, () => Array.from({ length: 3 + rnd(5) }, () => letters[rnd(28)]).join(''));
  const many = all(Array.from({ length: 1000 }, (_, i) => note(crypto.randomUUID(), { title: words[rnd(6000)], text: Array.from({ length: 60 }, () => words[Math.floor(rnd(6000) * Math.random())]).join(' '), groupId: 'g', edited: 1.8e12 + i * 7e6, order: -1.8e12 - i })), [group('g')]);
  const bytes = await pack(many);
  expect(readNotes(await unpack(bytes))).toEqual(many);
  console.log(`1000 notes of 60 words: ${Math.round(bytes.length / 1000)} KB packed, ${Math.round(new Blob([JSON.stringify(many)]).size / 1000)} KB plain`);
  expect(bytes.length).toBeLessThan(330_000);
  expect(eq(joinNotes(NONE, many, many), many)).toBe(true);
});
