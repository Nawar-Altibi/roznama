import { CornerDownLeft, Sunrise } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ISO, Item } from '../types';
import { addDays, count, DAYS, DAYS_SHORT, dayOf, fmtLength, monthOf, MONTHS, num, startOfWeek, toMinutes, weekDays, weekday } from '../lib/dates';
import { dayScore, habitDue, habitsOf, inbox, isDone, itemsOn, overdue, ranked, weekPool } from '../lib/plan';
import { openSheet, useStore, useUi } from '../store';
import { useItems } from '../google';
import { Flick, Row, useHeld, useMedia, useNow, useToday, WIDE } from '../ui';
import { QuickAdd } from '../quick-add';
import { byHand, type Group } from '../tasks';
import { Picture } from './photos';

/* What a day's page is made of, for the desktop's columns and for the phone. */

export const MOODS = ['', 'صعب', 'ماشي الحال', 'عادي', 'منيح', 'بيجنن'];

export function useDay(iso: ISO) {
  const today = useToday();
  const s = useStore();
  const items = useHeld(useItems());
  const mine = useHeld(s.items);
  const { weekStart } = s.settings;
  const entry = s.days[iso];
  const isToday = iso === today;
  const closed = isToday && !!entry?.closed;

  /* Rip the page only when the day has just been closed, not when browsing. */
  const [tearing, setTearing] = useState(false);
  const wasClosed = useRef(closed);
  useEffect(() => { wasClosed.current = closed; });
  const ripNow = closed && !wasClosed.current;
  useEffect(() => { if (ripNow) setTearing(true); }, [ripNow]);

  const all = itemsOn(items, iso);
  const tasks = all.filter((i) => i.kind === 'task');
  const open = tasks.filter((i) => !isDone(i, iso));
  const done = tasks.filter((i) => isDone(i, iso));
  const events = all.filter((i) => i.kind === 'event');
  const late = isToday ? overdue(mine, today, weekStart) : [];
  const pool = iso >= today ? weekPool(mine, startOfWeek(iso, weekStart)).filter((i) => !i.doneOn) : [];
  const habits = habitsOf(s).filter((h) => habitDue(h, iso)).sort((a, b) => a.order - b.order);
  const waiting = isToday ? inbox(s.items).length : 0;

  /* What has an hour stands by its hour; the rest is in the order it was put in. */
  const stars = open.filter((i) => i.star);
  const rest = open.filter((i) => !i.star);
  const here = (i: Item): Partial<Item> => (all.some((x) => x.id === i.id) ? {} : { date: iso, week: undefined });
  const groups: Record<string, Group> = {
    stars: { items: stars.filter(byHand), put: (i) => ({ ...here(i), ...ranked(1) }) },
    rest: { items: rest.filter(byHand), put: (i) => ({ ...here(i), ...(i.star ? ranked(4) : {}) }) },
    pool: { items: pool, put: (i) => (i.repeat ? null : { date: undefined, week: startOfWeek(iso, weekStart) }) },
  };

  const headline = closed ? 'خلص اليوم'
    : !open.length && !events.length ? (tasks.length ? 'خلّصت كل المهام' : iso < today ? 'ما كان في شي مكتوب' : 'يومك لسا فاضي')
    : [open.length && count(open.length, 'مهمة وحدة', 'مهمتين', 'مهام'), events.length && count(events.length, 'موعد واحد', 'موعدين', 'مواعيد')].filter(Boolean).join(' و');
  return {
    iso, today, isToday, closed, entry, all, open, done, events, late, pool, habits, waiting, headline, stars, rest, groups,
    tearing: tearing || ripNow, torn: () => setTearing(false),
    pullToday: (i: Item) => s.patch('items', i.id, { date: iso, week: undefined }),
  };
}
export type Day = ReturnType<typeof useDay>;

export const minutesOf = (d: Date) => d.getHours() * 60 + d.getMinutes();
export const useGoDay = () => { const go = useNavigate(); const today = useToday(); return (d: ISO) => go(d === today ? '/' : `/day/${d}`); };

/** What comes next with an hour, and how long until then. */
export function NextUp({ iso, isToday, closed }: Day) {
  const items = useItems();
  const now = minutesOf(useNow());
  const next = isToday && !closed ? itemsOn(items, iso).find((i) => i.time && !isDone(i, iso) && toMinutes(i.time) > now) : undefined;
  if (!next) return null;
  const wait = toMinutes(next.time!) - now;
  return (
    <button className="next-up" onClick={() => openSheet({ type: 'item', id: next.id, on: iso })}>
      <span>بعد {fmtLength(wait < 60 ? wait : Math.round(wait / 60) * 60)}</span>
      <strong>{next.title}</strong>
    </button>
  );
}

/** Seven small leaves, one for each day of the week. */
export function Days({ iso }: { iso: ISO }) {
  const today = useToday();
  const items = useItems();
  const wide = useMedia(WIDE);
  const weekStart = useStore((s) => s.settings.weekStart);
  const to = useGoDay();
  const week = weekDays(iso, weekStart);
  return (
    <nav className="days fillet" aria-label="أيام الأسبوع">
      <Flick className="days-in" onMove={(n) => to(addDays(iso, n * 7))}>
        {wide && <span className="days-at" style={{ '--at': week.indexOf(iso) } as CSSProperties} />}
        {week.map((d) => {
          const left = itemsOn(items, d).filter((i) => !isDone(i, d)).length;
          return (
            <button key={d} className={`${d === today ? 'now' : ''} ${weekday(d) === 5 ? 'friday' : ''}`} aria-current={d === iso ? 'date' : undefined} onClick={() => to(d)}>
              <span>{wide ? DAYS[weekday(d)] : DAYS_SHORT[weekday(d)]}</span> <b>{num(dayOf(d))}</b> <i data-n={Math.min(3, left)} />
              <span className="sr">{MONTHS[monthOf(d)]}{left ? `، ${count(left, 'شغلة وحدة', 'شغلتين', 'شغلات')}` : ''}</span>
            </button>
          );
        })}
      </Flick>
    </nav>
  );
}

export const Pull = ({ onClick, label = 'لليوم' }: { onClick: () => void; label?: string }) => (
  <button className="btn small quiet pull" onClick={onClick}><CornerDownLeft aria-hidden />{label}</button>
);

export function Look({ iso }: { iso: ISO }) {
  const e = useStore((s) => s.days[iso]);
  if (!e?.note && !e?.mood && !e?.photos?.length) return null;
  return (
    <div className="look">
      {e.mood && <strong>كان يوم {MOODS[e.mood]}</strong>}{e.note && <p>{e.note}</p>}
      {!!e.photos?.length && <div className="photos">{e.photos.map((p, i) => <button key={p.id} className="shot" aria-label={`افتح الصورة ${num(i + 1)}`} onClick={() => useUi.setState({ viewer: { photos: e.photos!, at: i } })}><Picture photo={p} /></button>)}</div>}
    </div>
  );
}

export function Closed({ iso }: { iso: ISO }) {
  const s = useStore();
  const { done, total } = dayScore(s, iso);
  const next = addDays(iso, 1);
  const list = itemsOn(useItems(), next);
  return (
    <>
      <p className="lead">{total ? <>خلّصت {num(done)} من {num(total)}. </> : null}الورقة انقطعت، ارتاح.</p>
      <Look iso={iso} />
      <section className="group">
        <h2><Sunrise aria-hidden /> بكرا</h2>
        {list.length ? <ul className="card stays">{list.map((i) => <Row key={i.id} item={i} on={next} />)}</ul> : <p className="muted">ما في شي لبكرا لسا.</p>}
      </section>
      <QuickAdd defaults={{ date: next }} placeholder="ضيف مهمة لبكرا…" />
      <button className="btn quiet" onClick={() => s.setDay(iso, { closed: false })}>رجّع ورقة اليوم</button>
    </>
  );
}
