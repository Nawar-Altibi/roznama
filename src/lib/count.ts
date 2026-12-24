import type { ISO, Item } from '../types';
import { addDays, diffDays, fmtTime, num, toISO, toMinutes } from './dates';
import { isDone, occursOn } from './plan';

/** Something being waited for. */
export interface Count {
  item: Item;
  /** The day it comes, the next one if it repeats. */
  on: ISO;
  days: number;
  /** Minutes until its hour, when it has one; below zero once it began. */
  minutes: number | null;
}

/** The first day from `from` on that it still has ahead. Four years and a bit, so 29 February is found. */
export function nextOn(item: Item, from: ISO): ISO | null {
  if (!item.date) return null;
  if (!item.repeat) return isDone(item) ? null : item.date >= from ? item.date : occursOn(item, from) ? from : null;
  let day = item.date > from ? item.date : from;
  for (let n = 0; n < 1500; n++, day = addDays(day, 1)) if (occursOn(item, day) && !isDone(item, day)) return day;
  return null;
}

/** Everything with a countdown, soonest first. What has passed is left out. */
export function countdowns(items: Item[], now: Date): Count[] {
  const today = toISO(now);
  return items
    .filter((i) => i.countdown)
    .flatMap((item): Count[] => {
      const on = nextOn(item, today);
      if (!on) return [];
      const days = diffDays(today, on);
      if (!item.time || (item.until && on !== item.date)) return [{ item, on, days, minutes: null }];
      const [y, m, d] = on.split('-').map(Number);
      return [{ item, on, days, minutes: Math.ceil((new Date(y, m - 1, d, 0, toMinutes(item.time)).getTime() - now.getTime()) / 60_000) }];
    })
    .sort((a, b) => a.on.localeCompare(b.on) || (a.item.time ?? '').localeCompare(b.item.time ?? '') || a.item.order - b.item.order);
}

const few = (n: number, one: string, many: string) => (n % 100 >= 3 && n % 100 <= 10 ? many : one);

/** What is written on the leaf: the big part, and the word under it. */
export function face({ item, days, minutes }: Count): { big: string; unit: string } {
  if (minutes === null) return days ? { big: num(days), unit: few(days, 'يوم', 'أيام') } : { big: 'اليوم', unit: 'وصلنا!' };
  if (minutes <= 0) return minutes > -(item.minutes ?? 60) ? { big: 'هلق', unit: 'وصلنا!' } : { big: 'اليوم', unit: `كان الساعة ${fmtTime(item.time!)}` };
  if (minutes < 60) return { big: num(minutes), unit: few(minutes, 'دقيقة', 'دقايق') };
  if (minutes < 24 * 60) return { big: `${num(Math.floor(minutes / 60))}:${num(String(minutes % 60).padStart(2, '0'))}`, unit: 'ساعة' };
  return { big: num(days), unit: few(days, 'يوم', 'أيام') };
}

/** Leaves still under the top one: the pad gets thinner as the day comes. */
export const layersLeft = (days: number): number => [0, 2, 7, 21, 60, 150].filter((n) => days > n).length;
