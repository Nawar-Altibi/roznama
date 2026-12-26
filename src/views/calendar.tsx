import { DndContext, DragOverlay, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { ChevronDown, Plus } from 'lucide-react';
import { useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { Goal, ISO, Item } from '../types';
import {
  addDays, addMonths, count, DAYS, DAYS_SHORT, dayOf, diffDays, fmtDay, fmtFull, fmtRange, fmtTime, MONTHS, monthDays, monthGrid, monthOf, num,
  weekDays, weekday, yearElapsed, yearOf,
} from '../lib/dates';
import { dayScore, goalPace, goalProgress, habitDue, habitMet, habitsOf, isDone, itemsOn, weekPool } from '../lib/plan';
import { useItems } from '../google';
import { useGround } from '../sort';
import { openSheet, useStore, useUi } from '../store';
import { byHand, type Group, SmallList, TaskSorter } from '../tasks';
import { MonthGoals } from './plan';
import { areaColor, Flick, Focus, Head, Pager, Progress, Row, useArea, useColor, useMedia, useToday, WIDE } from '../ui';
import { Turning } from '../leaf';
import { QuickAdd } from '../quick-add';

/* ---------- moving things between the days of a month ---------- */

function Board({ children }: { children: ReactNode }) {
  const patch = useStore((s) => s.patch);
  const [held, setHeld] = useState<Item | null>(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
  );
  const drop = ({ active, over }: DragEndEvent) => {
    const item = held;
    setHeld(null);
    if (!item || !over || active.id === over.id) return;
    const to = String(over.id);
    if (to !== item.date) patch('items', item.id, { date: to, week: undefined, order: Date.now() });
  };
  return (
    <DndContext sensors={sensors} onDragStart={(e) => setHeld(e.active.data.current as Item)} onDragCancel={() => setHeld(null)} onDragEnd={drop}>
      {children}
      <DragOverlay dropAnimation={{ duration: 180, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' }}>
        {held && <div className="held">{held.title}</div>}
      </DragOverlay>
    </DndContext>
  );
}

/** Repeating items stay put: their days come from the repeat, not from where they are dropped. Google's are moved there. */
function Movable({ item, children }: { item: Item; children: ReactNode }) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: item.id, data: item, disabled: !!item.repeat || !!item.google });
  return <div ref={setNodeRef} {...listeners} className={`movable ${isDragging ? 'dragging' : ''}`}>{children}</div>;
}

function Drop({ id, className, children, ...rest }: { id: string; className: string; children: ReactNode; 'aria-label'?: string }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return <section ref={setNodeRef} className={`${className} ${isOver ? 'over' : ''}`} {...rest}>{children}</section>;
}

/* ---------- week ---------- */

export function Week() {
  const today = useToday();
  const s = useStore();
  const { weekStart } = s.settings;
  const [at, setAt] = useState(today);
  const days = weekDays(at, weekStart);
  const week = days[0];
  const isNow = days.includes(today);
  const pool = weekPool(s.items, week);
  const items = useItems();
  const groups: Record<string, Group> = {
    ...Object.fromEntries(days.map((d) => [d, {
      items: itemsOn(items, d).filter(byHand),
      put: (i: Item) => (i.repeat || i.date === d ? null : { date: d, week: undefined }),
    }])),
    pool: { items: pool, put: (i) => (i.kind === 'event' || i.repeat || !i.date ? null : { date: undefined, time: undefined, week }) },
  };
  const loose = days.flatMap((d) => itemsOn(items, d)).filter((i) => !byHand(i) && !i.repeat && !i.google);
  const wide = useMedia(WIDE);
  // On a phone the week opens at today; the days behind it are folded away.
  const folded = !wide && isNow ? days.filter((d) => d < today) : [];
  const reviewed = s.periods[`w:${week}`]?.reviewed;
  const review = week <= today && <button className="btn quiet" onClick={() => openSheet({ type: 'review', week })}>{!wide ? 'المراجعة' : reviewed ? 'مراجعة الأسبوع' : 'راجع الأسبوع'}</button>;
  const focus = <Focus id={`w:${week}`} label="تركيز الأسبوع" placeholder="على شو بدك تركّز هالأسبوع؟" />;
  const sheets = <div className="week">{days.filter((d) => !folded.includes(d)).map((d) => <WeekDay key={d} iso={d} />)}</div>;
  return (
    <>
      <Head title={fmtRange(days[0], days[6])} foot={wide ? focus : <div className="top-foot">{focus}{review}</div>}>
        <Pager what="الأسبوع" onMove={(n) => setAt(addDays(at, n * 7))} onNow={() => setAt(today)} isNow={isNow} nowLabel="هالأسبوع" />
        {wide && review}
      </Head>
      <TaskSorter groups={groups} loose={loose} on={today}>
        {folded.length > 0 && <details className="done-group folded"><summary><ChevronDown aria-hidden />أول الأسبوع <span>{count(folded.length, 'يوم', 'يومين', 'أيام')}</span></summary>{folded.map((d) => <WeekDay key={d} iso={d} />)}</details>}
        {wide ? <Turning at={week}>{sheets}</Turning> : sheets}
        <Ground list="pool" className="pool" aria-label="مهام الأسبوع بلا يوم">
          <h2>لهالأسبوع، بلا يوم محدد</h2>
          <p className="muted wide-only">اسحب المهمة لليوم يلي بيناسبك.</p>
          <ul className="card"><SmallList list="pool" on={today} loose={[]} /></ul>
          <QuickAdd defaults={{ week }} placeholder="مهمة لهالأسبوع…" />
        </Ground>
      </TaskSorter>
    </>
  );
}

function Ground({ list, className, children, ...rest }: { list: string; className: string; children: ReactNode; 'aria-label'?: string }) {
  const { ref, over } = useGround(list);
  return <section ref={ref} className={`${className} ${over ? 'over' : ''}`} {...rest}>{children}</section>;
}

function WeekDay({ iso }: { iso: ISO }) {
  const today = useToday();
  const s = useStore();
  const list = itemsOn(useItems(), iso);
  const habits = habitsOf(s).filter((h) => habitDue(h, iso));
  const met = habits.filter((h) => habitMet(h, s.logs, iso)).length;
  const to = iso === today ? '/' : `/day/${iso}`;
  const wide = useMedia(WIDE);
  const add = () => useUi.setState({ capture: { date: iso } });
  const when = `${iso === today ? 'now' : ''} ${iso < today ? 'past' : ''} ${weekday(iso) === 5 ? 'friday' : ''}`;
  const rows = <SmallList list={iso} on={iso} loose={list.filter((i) => !byHand(i))} />;
  if (!wide) return (
    <Ground list={iso} className={`day-row ${when}`} aria-label={fmtFull(iso)}>
      <Link to={to}><span>{DAYS_SHORT[weekday(iso)]}</span><b>{num(dayOf(iso))}</b></Link>
      <div className={list.length ? 'day-list' : 'day-list none'}>
        {list.length > 0 && <ul className="card">{rows}</ul>}
        <footer>
          {list.length ? habits.length > 0 && iso <= today && <span>العادات {num(met)} من {num(habits.length)}</span> : <span>ما في شي لسا</span>}
          <button className="icon-btn" aria-label={`ضيف ليوم ${fmtFull(iso)}`} onClick={add}><Plus /></button>
        </footer>
      </div>
    </Ground>
  );
  return (
    <Ground list={iso} className={`week-day ${when}`} aria-label={fmtFull(iso)}>
      <header>
        <Link to={to}><span>{DAYS[weekday(iso)]}</span><b>{num(dayOf(iso))}</b></Link>
        <button className="icon-btn" aria-label={`ضيف ليوم ${fmtFull(iso)}`} onClick={add}><Plus /></button>
      </header>
      <ul className="compact">{rows}</ul>
      {habits.length > 0 && iso <= today && <footer>العادات {num(met)}/{num(habits.length)}</footer>}
    </Ground>
  );
}

/* ---------- month ---------- */

export function Month() {
  const today = useToday();
  const { month: param } = useParams();
  const go = useNavigate();
  const wide = useMedia(WIDE);
  const { settings } = useStore();
  const items = useItems();
  const first = param && /^\d{4}-(0[1-9]|1[0-2])$/.test(param) ? `${param}-01` : `${today.slice(0, 7)}-01`;
  const [y, m] = [yearOf(first), monthOf(first)];
  const isNow = first.slice(0, 7) === today.slice(0, 7);
  const [picked, setPicked] = useState<ISO | null>(null);
  const day = picked?.startsWith(first.slice(0, 7)) ? picked : isNow ? today : first;
  const grid = monthGrid(y, m, settings.weekStart);
  const move = (n: 1 | -1) => go(`/month/${addMonths(first, n).slice(0, 7)}`);
  const cells = (
    <div className="month" role="group" aria-label={`${MONTHS[m]} ${y}`}>
      {Array.from({ length: 7 }, (_, i) => (settings.weekStart + i) % 7).map((d) => <div key={d} className={`month-head ${d === 5 ? 'friday' : ''}`}>{wide ? DAYS[d] : DAYS_SHORT[d]}</div>)}
      {grid.map((d) => {
        const list = itemsOn(items, d);
        return (
          <Drop key={d} id={d} className={`cell ${monthOf(d) !== m ? 'out' : ''} ${d === today ? 'now' : ''} ${!wide && d === day ? 'picked' : ''} ${weekday(d) === 5 ? 'friday' : ''}`}>
            <button
              className="cell-day" aria-label={`${fmtFull(d)}، ${list.length ? count(list.length, 'شغلة وحدة', 'شغلتين', 'شغلات') : 'فاضي'}`}
              onClick={() => (wide ? go(d === today ? '/' : `/day/${d}`) : setPicked(d))}
            >{num(dayOf(d))}</button>
            {wide ? (
              <>
                {list.slice(0, list.length > 4 ? 3 : 4).map((i) => <Movable key={i.id} item={i}><Chip item={i} on={d} /></Movable>)}
                {list.length > 4 && <Link className="more" to={`/day/${d}`}>و{num(list.length - 3)} كمان</Link>}
              </>
            ) : <span className="pips">{list.slice(0, 4).map((i) => <Pip key={i.id} item={i} />)}</span>}
          </Drop>
        );
      })}
    </div>
  );
  return (
    <>
      <Head title={`${MONTHS[m]} ${num(y)}`} foot={<Focus id={`m:${first.slice(0, 7)}`} label="تركيز الشهر" placeholder="شو أهم شي بهالشهر؟" />}>
        <Pager what="الشهر" onMove={move} onNow={() => go('/month')} isNow={isNow} nowLabel="هالشهر" />
      </Head>
      <Board>{wide ? <Turning at={first}>{cells}</Turning> : <Flick onMove={move}>{cells}</Flick>}</Board>
      {!wide && (
        <section className="group">
          <h2><Link to={day === today ? '/' : `/day/${day}`}>{fmtFull(day)}</Link></h2>
          <ul className="card stays">{itemsOn(items, day).map((i) => <Row key={i.id} item={i} on={day} />)}<li><QuickAdd defaults={{ date: day }} placeholder={`ضيف لـ ${fmtDay(day)}…`} /></li></ul>
        </section>
      )}
      <MonthGoals year={y} month={m + 1} />
    </>
  );
}

function Chip({ item, on }: { item: Item; on: ISO }) {
  const color = useColor(item);
  return (
    <button className={`cal-chip ${item.kind} ${isDone(item, on) ? 'is-done' : ''}`} style={{ '--c': color } as CSSProperties} onClick={() => openSheet({ type: 'item', id: item.id, on })}>
      {item.time && <span>{fmtTime(item.time)}</span>}{item.title}
    </button>
  );
}
function Pip({ item }: { item: Item }) {
  return <i style={{ background: useColor(item) }} />;
}

/* ---------- year ---------- */

export function Year() {
  const today = useToday();
  const { year: param } = useParams();
  const go = useNavigate();
  const s = useStore();
  const year = param && /^\d{4}$/.test(param) ? Number(param) : yearOf(today);
  const isNow = year === yearOf(today);
  const goals = s.settings.hidden?.goals ? [] : s.goals.filter((g) => g.year === year && !g.month).sort((a, b) => a.order - b.order);
  const gone = yearElapsed(year, today);
  const left = diffDays(today, `${year}-12-31`);
  const lanes: [string, Goal[]][] = [
    ['على طول السنة', goals.filter((g) => !g.quarter)],
    ['الربع الأول', goals.filter((g) => g.quarter === 1)],
    ['الربع التاني', goals.filter((g) => g.quarter === 2)],
    ['الربع التالت', goals.filter((g) => g.quarter === 3)],
    ['الربع الرابع', goals.filter((g) => g.quarter === 4)],
  ];
  const wide = useMedia(WIDE);
  const setup = <Link className="btn quiet" to={`/setup/${year}`}>{goals.length ? 'عدّل خطة السنة' : `جهّز سنة ${num(year)}`}</Link>;
  const focus = <Focus id={`y:${year}`} label="كلمة السنة" placeholder="كلمة أو جملة لهالسنة…" />;
  return (
    <>
      <Head
        foot={wide ? <>{focus}<div className="year-line"><Progress ratio={gone} color="var(--bright)" label="راح من السنة" /></div></> : <div className="top-foot">{focus}{setup}</div>}
        title={num(year)}
        sub={gone === 0 ? `بتبلّش بعد ${count(diffDays(today, `${year}-01-01`), 'يوم', 'يومين', 'أيام')}` : gone === 1 ? 'خلصت' : `راح ${num(Math.round(gone * 100))}٪، وضل ${count(left, 'يوم', 'يومين', 'أيام')}`}
      >
        <Pager what="السنة" onMove={(n) => go(`/year/${year + n}`)} onNow={() => go('/year')} isNow={isNow} nowLabel="هالسنة" />
        {wide && setup}
      </Head>
      {wide ? <Turning at={String(year)}><Wall year={year} /></Turning> : <Wall year={year} />}
      {goals.length > 0 && (
        <section className="lanes">
          {lanes.filter(([, list]) => list.length).map(([name, list]) => (
            <div key={name}><h2>{name}</h2><ul className="card">{list.map((g) => <YearGoal key={g.id} g={g} />)}</ul></div>
          ))}
        </section>
      )}
    </>
  );
}

function YearGoal({ g }: { g: Goal }) {
  const s = useStore();
  const today = useToday();
  const area = useArea(g);
  const { ratio } = goalProgress(g, s);
  return (
    <li>
      <button onClick={() => openSheet({ type: 'goal', id: g.id })}>
        <span>{g.title}</span><span className="muted">{num(Math.round(ratio * 100))}٪</span>
        <Progress ratio={ratio} pace={goalPace(g, today)} color={areaColor(area)} label={g.title} />
      </button>
    </li>
  );
}

/** Every day of the year as a small leaf, darker the more of it was done. */
function Wall({ year }: { year: number }) {
  const today = useToday();
  const { items, habits, logs, settings, days: entries } = useStore();
  const levels = useMemo(() => {
    const d = { items, habits, logs, settings };
    const map = new Map<ISO, { level: number; done: number; total: number }>();
    for (let m = 0; m < 12; m++) for (const iso of monthDays(year, m)) {
      if (iso > today) break;
      const { done, total } = dayScore(d, iso);
      map.set(iso, { done, total, level: !total || !done ? 0 : Math.max(1, Math.ceil((done / total) * 4)) });
    }
    return map;
  }, [items, habits, logs, settings, year, today]);
  // What the pointer is over, said above it. Written straight to the page: 365 tiles need not be drawn again for it.
  const tip = useRef<HTMLParagraphElement>(null);
  const tell = (e: PointerEvent) => {
    const day = (e.target as Element).closest<HTMLElement>('.wall .tile');
    const el = tip.current;
    if (!day || !el || e.pointerType !== 'mouse') return;
    const [name, score] = day.getAttribute('aria-label')!.split(': ');
    el.replaceChildren(Object.assign(document.createElement('b'), { textContent: score ?? 'بلا مهام' }), name);
    const box = e.currentTarget.getBoundingClientRect();
    const at = day.getBoundingClientRect();
    const x = Math.min(box.width - el.offsetWidth - 8, Math.max(8, at.left - box.left + at.width / 2 - el.offsetWidth / 2));
    el.style.transform = `translate(${x}px, ${at.top - box.top - el.offsetHeight - 9}px)`;
  };
  return (
    <section className="wall-box" aria-label="أيام السنة" onPointerOver={tell}>
      <div className="wall">
        {MONTHS.map((name, m) => (
          <div className="wall-month" key={name}>
            <Link to={`/month/${year}-${String(m + 1).padStart(2, '0')}`}><span className="wide-only">{name}</span><span className="narrow-only">{num(m + 1)}</span></Link>
            {monthDays(year, m).map((d) => {
              const x = levels.get(d);
              const text = `${fmtFull(d)}${x?.total ? `: ${num(x.done)} من ${num(x.total)}` : ''}`;
              return (
                <Link
                  key={d} to={d === today ? '/' : `/day/${d}`} tabIndex={-1} aria-label={text}
                  className={`tile ${!x ? 'later' : x.total ? `l${x.level}` : 'none-planned'} ${d === today ? 'now' : ''} ${weekday(d) === 5 ? 'friday' : ''} ${entries[d]?.closed ? 'torn' : ''}`}
                />
              );
            })}
          </div>
        ))}
      </div>
      <p className="tip wide-only" aria-hidden ref={tip} />
      <p className="legend muted" aria-hidden><span>ولا شي</span><i className="tile l0" /><i className="tile l1" /><i className="tile l2" /><i className="tile l3" /><i className="tile l4" /><span>كل شي</span></p>
    </section>
  );
}

