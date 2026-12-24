import { describe, expect, it } from 'vitest';
import type { Item } from '../types';
import { countdowns } from './count';
import { onceEach, readFeed, rowFor, withGoogle, type FeedEvent } from './google';
import { itemsOn, layoutDay } from './plan';
import { alarms } from './remind';

const at = (d: number, h = 0, min = 0) => new Date(2026, 11, d, h, min).getTime();
const feed = (...events: Partial<FeedEvent>[]) => readFeed({ from: '2026-10-25', to: '2028-01-28', calendars: [{ name: 'شغل', color: '#2e7ac7' }], events: events.map((e, n) => ({ key: `k${n}`, title: `e${n}`, cal: 0, ...e })) })!;
const row = (x: Partial<Item>): Item => ({ id: 'r', kind: 'event', title: 'e0', order: 5, google: 'k0', date: '2026-12-24', time: '17:00', ...x });
const own: Item = { id: 'mine', kind: 'task', title: 'mine', date: '2026-12-24', order: 1 };

describe('events from Google', () => {
  it('come out on their day, at this clock', () => {
    const [i] = withGoogle([], feed({ at: at(24, 17), end: at(24, 18, 30), where: 'Zoom' }));
    expect(i).toMatchObject({ kind: 'event', date: '2026-12-24', time: '17:00', minutes: 90, source: { calendar: 'شغل', color: '#2e7ac7', where: 'Zoom' } });
    expect(i.until).toBeUndefined();
  });
  it('all day has no hour, several days show on each', () => {
    const list = withGoogle([], feed({ day: '2026-12-24', last: '2026-12-24' }, { day: '2026-12-25', last: '2026-12-27' }));
    expect(['2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28'].map((d) => itemsOn(list, d).map((i) => i.title).join())).toEqual(['e0', 'e1', 'e1', 'e1', '']);
    expect(list[0].time).toBeUndefined();
  });
  it('past midnight stays on its evening; two days with an hour do not fill the timeline of both', () => {
    const late = withGoogle([], feed({ at: at(24, 22), end: at(25, 2) }));
    expect([itemsOn(late, '2026-12-24').length, itemsOn(late, '2026-12-25').length]).toEqual([1, 0]);
    const trip = withGoogle([], feed({ at: at(24, 20), end: at(26, 14) }));
    expect(layoutDay(itemsOn(trip, '2026-12-24'))[0]).toMatchObject({ start: 1200, end: 1440 });
    expect(itemsOn(trip, '2026-12-25')[0].time).toBeUndefined();
    expect(itemsOn(trip, '2026-12-26').length).toBe(1);
    expect(withGoogle([], feed({ at: at(24), end: at(25) }))[0].until).toBeUndefined(); // midnight to midnight is one day
  });
  it('nonsense is left out, the rest stays', () => {
    expect(readFeed(null)).toBeNull();
    expect(readFeed({ events: [] })).toBeNull();
    expect(feed({ key: '' }, {}, { day: 'x' }, { at: at(24), title: '', color: 'url(x)' }).events).toMatchObject([{ title: 'بلا عنوان', color: undefined }]);
  });
});

describe('what was added to them here', () => {
  it('stays with the event when it moves or is renamed', () => {
    const [i] = withGoogle([row({ notes: 'hi', countdown: true })], feed({ title: 'new name', at: at(29, 9), end: at(29, 10) }));
    expect(i).toMatchObject({ id: 'r', title: 'new name', date: '2026-12-29', time: '09:00', notes: 'hi', countdown: true });
  });
  it('loses its old hour when it becomes all day', () => {
    const [i] = withGoogle([row({ minutes: 60, until: '2026-12-25', notes: 'hi' })], feed({ day: '2026-12-24' }));
    expect([i.time, i.minutes, i.until, i.notes]).toEqual([undefined, undefined, undefined, 'hi']);
  });
  it('finds it again under its real id, and after the hour of a series changed', () => {
    expect(withGoogle([row({ google: 'l7', notes: 'a' })], feed({ at: at(24, 17), end: at(24, 18) }))).toMatchObject([{ id: 'r', google: 'k0', notes: 'a' }]);
    expect(withGoogle([row({ google: 's@1', title: 'old', notes: 'b' })], feed({ key: 's@2', at: at(24, 19), end: at(24, 20) }))).toMatchObject([{ id: 'r', time: '19:00', notes: 'b' }]);
  });
  it('is hidden when the event is deleted, and shown as last seen when it is out of reach or nothing came', () => {
    expect(withGoogle([own, row({ notes: 'x' })], feed())).toEqual([own]);
    expect(withGoogle([row({ date: '2029-01-01', notes: 'x' })], feed()).length).toBe(1);
    expect(withGoogle([row({ notes: 'x' })], null).length).toBe(1);
    expect(withGoogle([own, row({ notes: 'x' })], readFeed({ off: true }))).toEqual([own]);
  });
  it('never doubles: one event takes one row', () => {
    const list = withGoogle([row({ notes: 'a' }), row({ id: 'r2', notes: 'b' })], feed({ at: at(24, 17), end: at(24, 18) }));
    expect(list.length).toBe(1);
  });
  it('is kept as a row without Google’s own part, and only while there is something in it', () => {
    const [e] = withGoogle([], feed({ at: at(24, 17), end: at(24, 18), details: 'secret' }));
    const r = rowFor(e, { notes: 'n' })!;
    expect(r).toMatchObject({ id: 'g:k0', google: 'k0', title: 'e0', date: '2026-12-24', notes: 'n' });
    expect(r.source).toBeUndefined();
    expect(rowFor(r, { notes: undefined })).toBeNull();
    expect(rowFor(e, { alerts: [] })).toBeNull(); // no reminder is what it has anyway
  });
});

describe('reminders and countdowns', () => {
  const NOW = new Date(2026, 11, 24, 8, 0);
  const plan = (items: Item[], morning?: string) => ({ items, projects: [], habits: [], logs: {}, settings: { morning, lead: 10 } });
  it('ring only when asked: Google rings by itself', () => {
    const f = feed({ at: at(24, 17), end: at(24, 18) });
    expect(alarms(plan(withGoogle([own], f)), NOW)).toEqual([]);
    expect(alarms(plan(withGoogle([row({ alerts: [60] })], f)), NOW)).toEqual([{ id: 'r/60:2026-12-24', at: at(24, 16), title: 'e0', body: 'بعد ساعة', google: 'k0', lead: 60 }]);
  });
  it('but the morning counts them', () => {
    expect(alarms(plan(withGoogle([own], feed({ at: at(24, 17), end: at(24, 18) })), '09:00'), NOW)[0].body).toBe('عندك مهمة وموعد. أول موعد: e0، الساعة ٥ م');
  });
  it('ring once for several days, before the first', () => {
    const f = feed({ day: '2026-12-26', last: '2026-12-29' });
    expect(alarms(plan(withGoogle([row({ alerts: [1440] })], f)), NOW).map((a) => [a.at, a.body])).toEqual([[at(25, 9), 'بكرا']]);
  });
  it('count down to the first day, and say so while it lasts', () => {
    const f = feed({ at: at(23, 20), end: at(26, 14) });
    expect(countdowns(withGoogle([row({ countdown: true })], f), NOW)).toMatchObject([{ days: 0, minutes: null }]);
  });
  it('lists a series once, at its next time', () => {
    const list = withGoogle([own], feed(...[20, 23, 24, 25].map((d) => ({ key: `s@${d}`, at: at(d, 9), end: at(d, 10) })), { key: 'over@1', at: at(1), end: at(1, 1) }, { key: 'over@2', at: at(2), end: at(2, 1) }));
    expect(onceEach(list, '2026-12-24').map((i) => i.google ?? i.id)).toEqual(['mine', 's@24', 'over@2']);
  });
});
