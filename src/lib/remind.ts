import type { Data, Item } from '../types';
import { addDays, count, fmtLength, fmtTime, fromMinutes, num, toISO, toMinutes } from './dates';
import { habitDue, habitMet, habitsOf, isDone, itemsOn, streak } from './plan';

/** One notification, and the moment it is due (epoch milliseconds). */
export interface Alarm {
  id: string; at: number; title: string; body: string;
  /** For an event of Google's: its key and the minutes before. The phone moves this with the event, app closed (CalendarFeed.java),
      so its words must not name an hour. */
  google?: string; lead?: number;
}

/* The phone rings from this list with the app closed, so it has to reach far enough ahead
   to survive a month of not opening it. The cap keeps the saved list small. */
const AHEAD = 30;
const MOST = 300;

type Plan = Pick<Data, 'items' | 'projects' | 'habits' | 'logs'> & { settings: Partial<Data['settings']> };

const DAY = 24 * 60;
/** Something with no hour counts from here. */
const NINE = 9 * 60;

/** The reminders an item really has. The general setting is only for what has an hour, and not for Google's: that one rings already. */
export const alertsOf = (i: Item, lead: number): number[] => [...new Set(i.alerts ?? (i.time && !i.google ? [lead] : []))].sort((a, b) => a - b);

const length = (min: number): string =>
  min % (7 * DAY) === 0 ? count(min / (7 * DAY), 'أسبوع', 'أسبوعين', 'أسابيع')
  : min % DAY === 0 ? count(min / DAY, 'يوم', 'يومين', 'أيام')
  : fmtLength(min);

/** Which day an item with no hour rings, and when: «٩ ص» the day before is one day back. */
const back = (min: number) => ({ days: Math.ceil(Math.max(0, min - NINE) / DAY), time: fromMinutes((((NINE - min) % DAY) + DAY) % DAY) });

/** «قبل ١٠ دقايق», «قبل بيوم»; with no hour also the hour it rings: «بنفس اليوم، ٩ ص». */
export function alertLabel(min: number, timed: boolean): string {
  if (timed) return !min ? 'بوقته' : `قبل ${min % DAY ? '' : 'ب'}${length(min)}`;
  const { days, time } = back(min);
  return `${days ? `قبل ب${length(days * DAY)}` : 'بنفس اليوم'}، ${fmtTime(time)}`;
}

/** What the notification says about how far it is. */
function away(min: number, time?: string, noHour?: boolean): string {
  const days = time ? (min % DAY ? 0 : min / DAY) : back(min).days;
  const when = days === 1 ? 'بكرا' : days ? `بعد ${length(days * DAY)}` : !time ? 'اليوم' : min ? `بعد ${length(min)}` : '';
  return !when ? 'هلق وقته' : time && !noHour ? `${when}، الساعة ${fmtTime(time)}` : when;
}

/** Everything still to ring after `now`, soonest first. */
export function alarms(d: Plan, now: Date, ahead = AHEAD): Alarm[] {
  const today = toISO(now);
  const lead = d.settings.lead ?? 10;
  const morning = d.settings.morning;
  const out: Alarm[] = [];
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead + 1).getTime();
  // Something further off can still ring inside these days: «قبل بأسبوع».
  const reach = Math.ceil(Math.max(0, ...d.items.flatMap((i) => i.alerts ?? [])) / DAY);
  for (let n = 0; n <= ahead + reach; n++) {
    const day = addDays(today, n);
    const [y, m, dd] = day.split('-').map(Number);
    // Built from the clock time, so it stays right across a daylight-saving change.
    const push = (id: string, minutes: number, title: string, body: string, more?: Partial<Alarm>) => {
      const at = new Date(y, m - 1, dd, 0, minutes).getTime();
      if (at > now.getTime() && at < end) out.push({ id: `${id}:${day}`, at, title, body, ...more });
    };
    const open = itemsOn(d.items, day).filter((i) => !isDone(i, day));
    for (const i of open) {
      if (i.until && i.date !== day) continue; // once, before the first of its days
      for (const min of alertsOf(i, lead)) {
        push(i.alerts ? `${i.id}/${min}` : i.id, (i.time ? toMinutes(i.time) : NINE) - min, i.title, away(min, i.time, !!i.google), i.google ? { google: i.google, lead: min } : undefined);
      }
    }
    for (const h of habitsOf(d)) {
      if (!h.at || !habitDue(h, day) || habitMet(h, d.logs, day)) continue;
      const run = n === 0 ? streak(h, d.logs, today) : 0;
      push(h.id, toMinutes(h.at), h.title, run > 1 ? `صرلك ${count(run, 'يوم', 'يومين', 'أيام')} ورا بعض، كمّلها اليوم` : 'هلق وقتها');
    }
    if (morning) {
      const tasks = open.filter((i) => i.kind === 'task').length;
      const events = open.filter((i) => i.kind === 'event');
      const due = d.projects.filter((p) => p.due === day && p.status === 'active');
      const parts = [
        tasks && count(tasks, 'مهمة', 'مهمتين', 'مهام'),
        events.length && count(events.length, 'موعد', 'موعدين', 'مواعيد'),
      ].filter(Boolean).join(' و');
      const first = events.find((i) => i.time);
      const body = [
        parts && `عندك ${parts}`,
        first && `أول موعد: ${first.title}، الساعة ${fmtTime(first.time!)}`,
        ...due.map((p) => `اليوم آخر يوم لمشروع «${p.title}»`),
      ].filter(Boolean).join('. ');
      if (body) push('morning', toMinutes(morning), 'يومك', body);
    }
  }
  return out.sort((a, b) => a.at - b.at).slice(0, MOST);
}

/** «٣ تذكيرات جايين، أولهن …» for the settings page. */
export const nextUp = (list: Alarm[]): string | null => {
  if (!list.length) return null;
  const d = new Date(list[0].at);
  const time = fmtTime(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
  return `التذكير الجاي: ${list[0].title}، ${num(d.getDate())}/${num(d.getMonth() + 1)} الساعة ${time}.`;
};
