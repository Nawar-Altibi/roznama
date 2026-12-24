import { describe, expect, it } from 'vitest';
import type { Item } from '../types';
import { countdowns, face, layersLeft, nextOn } from './count';

const NOW = new Date(2026, 11, 24, 18, 0); // a Thursday, 6 in the evening
const item = (x: Partial<Item>): Item => ({ id: 'i', kind: 'event', title: 'سفرة', date: '2026-12-24', order: 0, countdown: true, ...x });
const leaf = (x: Partial<Item>, now = NOW) => { const [c] = countdowns([item(x)], now); return c ? Object.values(face(c)).join(' ') : null; };

describe('countdowns', () => {
  it('counts days, whatever the hour is now', () => {
    expect(leaf({ date: '2027-01-05' })).toBe('١٢ يوم');
    expect(leaf({ date: '2026-12-31' })).toBe('٧ أيام');
    expect(leaf({ date: '2026-12-25' })).toBe('١ يوم');
    expect(leaf({ date: '2027-01-05', time: '09:00' })).toBe('١٢ يوم');
  });
  it('counts the hours of the last day, then the minutes', () => {
    expect(leaf({ date: '2026-12-25', time: '19:00' })).toBe('١ يوم'); // 25 hours
    expect(leaf({ date: '2026-12-25', time: '09:05' })).toBe('١٥:٠٥ ساعة');
    expect(leaf({ time: '18:40' })).toBe('٤٠ دقيقة');
    expect(leaf({ time: '18:05' })).toBe('٥ دقايق');
  });
  it('says when it is here, and leaves when the day is over', () => {
    expect(leaf({})).toBe('اليوم وصلنا!');
    expect(leaf({ time: '18:00' })).toBe('هلق وصلنا!');
    expect(leaf({ time: '14:00' })).toBe('اليوم كان الساعة ٢ م');
    expect(leaf({ date: '2026-12-23' })).toBe(null);
    expect(leaf({ doneOn: '2026-12-24', kind: 'task' })).toBe(null);
  });
  it('goes on to the next time when it repeats', () => {
    expect(nextOn(item({ date: '2020-03-01', repeat: { every: 'year' } }), '2026-12-24')).toBe('2027-03-01');
    expect(nextOn(item({ date: '2024-02-29', repeat: { every: 'year' } }), '2026-12-24')).toBe('2027-02-28');
    expect(nextOn(item({ date: '2026-12-24', repeat: { every: 'week' }, skip: ['2026-12-24'] }), '2026-12-24')).toBe('2026-12-31');
    expect(nextOn(item({ date: undefined }), '2026-12-24')).toBe(null);
  });
  it('puts the soonest first, and only what was asked for', () => {
    const list = [item({ id: 'c', date: '2027-02-01' }), item({ id: 'b', time: '21:00' }), item({ id: 'a', time: '20:00' }), item({ id: 'x', countdown: undefined })];
    expect(countdowns(list, NOW).map((c) => c.item.id)).toEqual(['a', 'b', 'c']);
  });
  it('gets thinner', () => expect([0, 1, 5, 14, 30, 100, 400].map(layersLeft)).toEqual([0, 1, 2, 3, 4, 5, 6]));
});
