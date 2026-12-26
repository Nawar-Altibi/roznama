import { ArrowDownToLine, CalendarRange, Check, ChevronDown, ChevronRight, CornerDownLeft, Flag, Plus, Target } from 'lucide-react';
import { useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { Goal, Item, Project, ProjectStatus } from '../types';
import { addDays, addMonths, count, DAYS, diffDays, fmtDay, fmtNear, monthOf, MONTHS, num, startOfWeek, weekday, yearOf } from '../lib/dates';
import { goalPace, goalProgress, goalSpan, inbox, monthKey, overdue, projectProgress, type Rank, ranked, rankOf, RANKS } from '../lib/plan';
import { useItems } from '../google';
import { openSheet, undoable, useStore } from '../store';
import { AreaPick, areaColor, AutoText, Choice, Empty, Field, Head, knock, MiniMonth, Pager, Progress, RankFlag, Row, Sheet, StepList, Tick, Top, useArea, useHeld, useMedia, useToday, WIDE } from '../ui';
import { QuickAdd } from '../quick-add';
import { byHand, type Group, RankSort, TaskHint, TaskList, TaskSorter } from '../tasks';
import { Photos } from './photos';

/** A one-line "new thing" box: name it, then its panel opens for the details. */
export function NewLine({ label, onAdd }: { label: string; onAdd: (title: string) => void }) {
  const [title, setTitle] = useState('');
  return (
    <form className="quick" onSubmit={(e: FormEvent) => { e.preventDefault(); if (title.trim()) { onAdd(title.trim()); setTitle(''); } }}>
      <div className="quick-line"><Plus aria-hidden /><input value={title} maxLength={160} onChange={(e) => setTitle(e.target.value)} placeholder={`${label}…`} aria-label={label} />{title.trim() && <button className="btn small">ضيف</button>}</div>
    </form>
  );
}

/* ---------- tasks ---------- */

export function Tasks() {
  const today = useToday();
  const s = useStore();
  const { weekStart } = s.settings;
  const [view, setView] = useState<'open' | 'rank' | 'done'>(s.settings.tasksBy ?? 'open');
  const look = (v: typeof view) => { setView(v); if (v !== 'done') s.setSettings({ tasksBy: v === 'rank' ? v : undefined }); };
  const week = startOfWeek(today, weekStart);
  const items = useHeld(s.items);
  const tasks = items.filter((i) => i.kind === 'task');
  const late = overdue(items, today, weekStart);
  const lateIds = new Set(late.map((i) => i.id));
  const box = inbox(items);
  const dated = tasks.filter((i) => i.date && !i.repeat && !i.doneOn && !lateIds.has(i.id)).sort((a, b) => a.date!.localeCompare(b.date!) || (a.time ?? '9').localeCompare(b.time ?? '9') || a.order - b.order);
  const byDay = Object.entries(Object.groupBy(dated, (i) => i.date!)) as [string, Item[]][];
  const weekly = Object.entries(Object.groupBy(tasks.filter((i) => !i.date && i.week && i.week >= week && !i.doneOn), (i) => i.week!)) as [string, Item[]][];
  const repeating = tasks.filter((i) => i.repeat).sort((a, b) => a.order - b.order);
  const done = tasks.filter((i) => i.doneOn).sort((a, b) => b.doneOn!.localeCompare(a.doneOn!));
  const shown = done.slice(0, 100);
  const groups: Record<string, Group> = {
    box: { items: box, put: (i) => (i.repeat ? null : { date: undefined, week: undefined, time: undefined }) },
    ...Object.fromEntries(byDay.map(([d, list]) => [d, { items: list.filter(byHand), put: (i: Item) => (i.repeat ? null : { date: d, week: undefined }) }])),
    ...Object.fromEntries(weekly.map(([w, list]) => [`w:${w}`, { items: list.toSorted((a, b) => a.order - b.order), put: (i: Item) => (i.repeat ? null : { date: undefined, time: undefined, week: w }) }])),
    repeating: { items: repeating.filter(byHand) },
  };
  const move = (i: Item, to: Partial<Item>) => s.patch('items', i.id, { date: undefined, week: undefined, ...to });
  const nothing = !late.length && !box.length && !dated.length && !weekly.length && !repeating.length;
  return (
    <div className="narrow">
      <Head title="المهام">
        <Choice label="رتّب حسب" value={view} onChange={look} options={[['open', 'الوقت'], ['rank', 'الأولوية'], ['done', 'الخالصة']]} />
      </Head>
      {view === 'done' ? (
        shown.length ? (
          <>
            <ul className="card">{shown.map((i) => <Row key={i.id} item={i} on={i.doneOn!} showDate />)}</ul>
            {done.length > shown.length && <p className="muted">عم نعرض آخر {num(100)} من {num(done.length)}.</p>}
          </>
        ) : <Empty title="لسا ما خلّصت ولا مهمة." />
      ) : (
        <>
          <QuickAdd placeholder="فضّي راسك هون، ورتّب بعدين…" />
          {nothing && <Empty title="ما في مهام مفتوحة.">أي شي بتكتبه بلا وقت بيستناك هون لترتّبه.</Empty>}
          {!nothing && view === 'rank' && <ByRank tasks={tasks.filter((i) => !i.doneOn).sort((a, b) => a.order - b.order)} />}
          {!nothing && view === 'open' && (
            <TaskSorter groups={groups} on={today}><div className="split">
              {(box.length > 0 || late.length > 0) && (
                <div>
                  {box.length > 0 && (
                    <section className="group">
                      <h2>الوارد، بدها ترتيب <span>{num(box.length)}</span><RankSort items={box} /></h2>
                      <TaskList list="box" on={today} tools={(i) => (
                        <div className="row-acts">
                          <button className="btn small quiet" onClick={() => move(i, { date: today })}>اليوم</button>
                          <button className="btn small quiet" onClick={() => move(i, { date: addDays(today, 1) })}>بكرا</button>
                          <button className="btn small quiet" onClick={() => move(i, { week })}>هالأسبوع</button>
                        </div>
                      )} />
                    </section>
                  )}
                  {late.length > 0 && (
                    <section className="group late-group">
                      <h2>فات وقتها <span>{num(late.length)}</span><button className="btn small quiet" onClick={() => undoable('انتقلوا كلهم لليوم', () => late.forEach((i) => move(i, { date: today })))}>كلهم لليوم</button></h2>
                      <ul className="card">{late.map((i) => <Row key={i.id} item={i} on={today} showDate />)}</ul>
                    </section>
                  )}
                </div>
              )}
              {(byDay.length > 0 || weekly.length > 0 || repeating.length > 0) && (
                <div>
                  {byDay.map(([d, list]) => {
                    const near = fmtNear(d, today);
                    return <section className="group" key={d}><h2><Link to={d === today ? '/' : `/day/${d}`}>{near}</Link>{near !== fmtDay(d) && <small>{DAYS[weekday(d)] === near ? fmtDay(d) : `${DAYS[weekday(d)]} ${fmtDay(d)}`}</small>}<RankSort items={groups[d].items} /></h2><TaskList list={d} on={d} before={list.filter((i) => !byHand(i)).map((i) => <Row key={i.id} item={i} on={d} />)} /></section>;
                  })}
                  {weekly.sort().map(([w]) => <section className="group" key={w}><h2>{w === week ? 'خلال هالأسبوع' : `خلال أسبوع ${fmtDay(w)}`}<RankSort items={groups[`w:${w}`].items} /></h2><TaskList list={`w:${w}`} on={today} /></section>)}
                  {repeating.length > 0 && <section className="group"><h2>بتتكرر</h2><TaskList list="repeating" on={today} before={repeating.filter((i) => !byHand(i)).map((i) => <Row key={i.id} item={i} on={today} />)} /></section>}
                </div>
              )}
            </div><TaskHint of={tasks.filter((i) => !i.doneOn)} /></TaskSorter>
          )}
        </>
      )}
    </div>
  );
}

/** Everything open, by how much it matters. Carrying a task to another list changes its priority. */
function ByRank({ tasks }: { tasks: Item[] }) {
  const today = useToday();
  const levels = ([1, 2, 3, 4] as Rank[]).map((r) => ({ r, items: tasks.filter((i) => rankOf(i) === r) }));
  const groups = Object.fromEntries(levels.map(({ r, items }) => [`r${r}`, { items, put: () => ranked(r) }]));
  const level = ({ r, items }: (typeof levels)[number]) => (
    <section className="group" key={r}>
      <h2><RankFlag rank={r} />{r === 4 ? 'بلا أولوية' : `أولوية ${RANKS[r]}`} <span>{num(items.length)}</span></h2>
      <TaskList list={`r${r}`} on={(i) => (!i.repeat && i.date && i.date > today ? i.date : today)} showDate={(i) => !i.repeat} none="ولا مهمة. اسحب وحدة لهون." />
    </section>
  );
  return <TaskSorter groups={groups} on={today}><div className="split"><div>{levels.slice(0, 2).map(level)}</div><div>{levels.slice(2).map(level)}</div></div><TaskHint of={tasks} /></TaskSorter>;
}

/* ---------- projects ---------- */

export const STATUS: [ProjectStatus, string][] = [['active', 'شغّال'], ['idea', 'فكرة'], ['paused', 'موقّف'], ['done', 'خلص']];

export function Projects() {
  const { projects, add } = useStore();
  const go = useNavigate();
  const list = (st: ProjectStatus) => projects.filter((p) => p.status === st).sort((a, b) => (a.due ?? '9').localeCompare(b.due ?? '9') || a.order - b.order);
  const names: Record<ProjectStatus, string> = { active: 'شغّالة هلأ', idea: 'أفكار', paused: 'موقّفة', done: 'خلصت' };
  return (
    <>
      <Head title="المشاريع" />
      <NewLine label="مشروع جديد" onAdd={(title) => go(`/projects/${add('projects', { title, status: 'active' })}`)} />
      {!projects.length && <Empty title="ما في مشاريع لسا.">المشروع هو أي شي بيحتاج أكتر من خطوة: تطبيق، وظيفة جامعة، سفرة.</Empty>}
      {STATUS.map(([st]) => list(st).length > 0 && (
        <section className="group" key={st}>
          <h2>{names[st]} <span>{num(list(st).length)}</span></h2>
          <ul className="cards">{list(st).map((p) => <ProjectRow key={p.id} p={p} />)}</ul>
        </section>
      ))}
    </>
  );
}

function ProjectRow({ p }: { p: Project }) {
  const items = useStore((s) => s.items);
  const today = useToday();
  const area = useArea(p);
  const { done, total, next } = projectProgress(p, items);
  const late = p.due && p.due < today && p.status !== 'done';
  return (
    <li className="project" style={{ '--c': areaColor(area) } as CSSProperties}>
      <Link to={`/projects/${p.id}`}>
        <strong>{p.title}</strong>
        <span className="row-meta">
          {area && <span className="tag">{area.name}</span>}
          {p.due && <span className={late ? 'late' : ''}><Flag aria-hidden />{fmtNear(p.due, today)}</span>}
          {total > 0 && <span>{num(done)} من {num(total)}</span>}
        </span>
        {total > 0 && <Progress ratio={done / total} color={areaColor(area)} label={`تقدّم ${p.title}`} />}
      </Link>
      {p.status !== 'done' && (
        <p className="next">{next ? <><span>الخطوة الجاية</span><button className="link" onClick={() => openSheet({ type: 'item', id: next.id })}>{next.title}</button></> : <span>{total ? 'كل المهام خلصت. في خطوة تانية؟' : 'ما إله أول خطوة لسا.'}</span>}</p>
      )}
    </li>
  );
}

export function ProjectPage() {
  const { id } = useParams();
  const s = useStore();
  const go = useNavigate();
  const today = useToday();
  const wide = useMedia(WIDE);
  const [pickDue, setPickDue] = useState(false);
  const items = useHeld(useItems());
  const p = s.projects.find((x) => x.id === id);
  const area = useArea(p ?? {});
  if (!p) return <><Head title="المشاريع" back="/projects" /><Empty title="هالمشروع مو موجود."><Link to="/projects">رجاع للمشاريع</Link></Empty></>;
  const set = (c: Partial<Project>) => s.patch('projects', p.id, c);
  const mine = items.filter((i) => i.projectId === p.id).sort((a, b) => a.order - b.order);
  const open = mine.filter((i) => !i.doneOn);
  const done = mine.filter((i) => i.doneOn);
  const { total } = projectProgress(p, s.items);
  const goals = s.goals.filter((g) => goalSpan(g)[1] >= today || g.id === p.goalId);
  const title = <AutoText className="page-title" value={p.title} required onSave={(t) => set({ title: t })} aria-label="اسم المشروع" />;
  const progress = total > 0 && <div className="top-foot"><Progress ratio={done.length / total} color="var(--bright)" label="تقدّم المشروع" /><span>{num(done.length)} من {num(total)}</span></div>;
  return (
    <>
      <h1 className="sr">{p.title}</h1>
      <Top>
        {wide && <nav className="crumbs"><Link to="/projects">المشاريع</Link></nav>}
        <div className="top-line">{!wide && <Link className="icon-btn" to="/projects" aria-label="رجاع للمشاريع"><ChevronRight /></Link>}{title}</div>
        {progress}
      </Top>
      <div className="project-page">
        <section>
          <QuickAdd defaults={{ projectId: p.id }} placeholder={mine.length ? 'خطوة جديدة…' : 'شو أول خطوة؟'} />
          {open.length > 0 && (
            <TaskSorter groups={{ open: { items: open.filter((i) => !i.google) } }} on={today}>
              <RankSort items={open.filter((i) => !i.google)} />
              <TaskList list="open" on={(i) => (i.repeat ? today : i.date ?? today)} showDate={() => true} before={open.filter((i) => i.google).map((i) => <Row key={i.id} item={i} on={i.date ?? today} showDate />)} />
              <TaskHint of={open} />
            </TaskSorter>
          )}
          {done.length > 0 && <details className="group done-group"><summary><ChevronDown aria-hidden />خلص <span>{num(done.length)}</span></summary><ul className="card">{done.map((i) => <Row key={i.id} item={i} on={i.doneOn!} />)}</ul></details>}
          <Field label="ملاحظات"><AutoText className="notes" value={p.notes ?? ''} placeholder="روابط، أفكار، قرارات…" onSave={(notes) => set({ notes: notes || undefined })} /></Field>
          <Field label="صور" group><Photos value={p.photos} onChange={(photos) => set({ photos })} /></Field>
        </section>
        <aside>
          <Field label="الحالة" group><Choice label="الحالة" value={p.status} options={STATUS} onChange={(status) => set({ status })} /></Field>
          <Field label="آخر موعد" group>
            <div className="chips">
              <button className="chip" aria-expanded={pickDue} aria-pressed={!!p.due} onClick={() => setPickDue(!pickDue)}>{p.due ? fmtDay(p.due, true) : 'حدّد تاريخ'}</button>
              {p.due && <button className="chip" onClick={() => set({ due: undefined })}>شيله</button>}
            </div>
            {p.due && p.status !== 'done' && <p className="muted">{p.due < today ? `فات من ${count(diffDays(p.due, today), 'يوم', 'يومين', 'أيام')}` : p.due === today ? 'اليوم' : `ضل ${count(diffDays(today, p.due), 'يوم', 'يومين', 'أيام')}`}</p>}
            {pickDue && <MiniMonth value={p.due} onPick={(due) => { set({ due }); setPickDue(false); }} />}
          </Field>
          <Field label="بيخدم هدف">
            <select className="input" value={p.goalId ?? ''} onChange={(e) => set({ goalId: e.target.value || undefined })}>
              <option value="">ولا هدف</option>{goals.map((g) => <option key={g.id} value={g.id}>{goalName(g)}</option>)}
            </select>
          </Field>
          <Field label="الجانب من حياتك" group><AreaPick value={p.areaId ?? area?.id} onChange={(areaId) => set({ areaId })} /></Field>
          <button className="btn danger" onClick={() => undoable('انحذف المشروع، ومهامه ضلت بالمهام', () => { s.remove('projects', p.id); go('/projects'); })}>احذف المشروع</button>
        </aside>
      </div>
    </>
  );
}

/* ---------- goals ---------- */

export const goalText = (g: Goal, value: number, target: number): string =>
  g.measure === 'tick' ? ''
  : g.measure === 'steps' ? (target ? `${num(value)} من ${count(target, 'خطوة وحدة', 'خطوتين', 'خطوات')}` : 'بلا خطوات لسا')
  : g.measure === 'habit' ? (target ? `${num(value)} من ${num(target)} مرة` : `${num(value)} مرة`)
  : target ? `${num(value)} من ${num(target)} ${g.unit ?? ''}` : 'بلا رقم لسا';

const monthName = (year: number, month: number, now: number) => `${MONTHS[month - 1]}${year === now ? '' : ` ${num(year)}`}`;
/** In a list of goals of every length, a month's goal says which month. */
export const goalName = (g: Goal) => (g.month ? `${g.title} (${MONTHS[g.month - 1]})` : g.title);

/** A year's goals, or a month's: the address says which. */
export function Goals() {
  const today = useToday();
  const { at = '' } = useParams();
  const go = useNavigate();
  const { goals, areas, add } = useStore();
  const now = yearOf(today);
  const byMonth = /^\d{4}-(0[1-9]|1[0-2])$/.test(at);
  const year = /^\d{4}/.test(at) ? Number(at.slice(0, 4)) : now;
  const month = byMonth ? monthOf(`${at}-01`) + 1 : 0;
  const thisMonth = today.slice(0, 7);
  const scale = <Choice label="أهداف شو" value={byMonth ? 'month' : 'year'} options={[['year', 'السنة'], ['month', 'الشهر']]} onChange={(v) => go(v === 'month' ? `/goals/${year === now ? thisMonth : `${year}-01`}` : year === now ? '/goals' : `/goals/${year}`, { replace: true })} />;
  if (byMonth) return (
    <div className="narrow">
      <Head title={`أهداف ${monthName(year, month, now)}`} foot={<div className="top-foot">{scale}</div>}>
        <Pager what="الشهر" onMove={(n) => go(`/goals/${addMonths(`${at}-01`, n).slice(0, 7)}`)} onNow={() => go(`/goals/${thisMonth}`)} isNow={at === thisMonth} nowLabel="هالشهر" />
      </Head>
      <MonthGoals year={year} month={month} alone />
    </div>
  );
  const mine = goals.filter((g) => g.year === year && !g.month).sort((a, b) => a.order - b.order);
  const groups = [...areas.map((a) => [a, mine.filter((g) => g.areaId === a.id)] as const), [undefined, mine.filter((g) => !areas.some((a) => a.id === g.areaId))] as const].filter(([, l]) => l.length);
  return (
    <div className="narrow">
      <Head title={`أهداف ${num(year)}`} foot={<div className="top-foot">{scale}</div>}>
        <Pager what="السنة" onMove={(n) => go(`/goals/${year + n}`)} onNow={() => go('/goals')} isNow={year === now} nowLabel="هالسنة" />
      </Head>
      <NewLine label={`هدف جديد لـ ${num(year)}`} onAdd={(title) => openSheet({ type: 'goal', id: add('goals', { title, year, measure: 'steps', steps: [] }) })} />
      {!mine.length && <Empty title={`ما في أهداف لسنة ${num(year)} لسا.`}><Link to={`/setup/${year}`}>جهّز السنة خطوة خطوة</Link>، أو اكتب هدف فوق.</Empty>}
      <div className="goal-groups">
        {groups.map(([a, list]) => (
          <section className="group" key={a?.id ?? 'none'}>
            <h2 className="area-head" style={{ '--c': areaColor(a) } as CSSProperties}>{a ? <Link to={`/areas/${a.id}`}>{a.name}</Link> : 'بلا جانب'}</h2>
            <ul className="card">{list.map((g) => <GoalRow key={g.id} g={g} />)}</ul>
          </section>
        ))}
      </div>
    </div>
  );
}

/** A month's goals, on their own page and under the month's calendar. What earlier months left open waits below this month's. */
export function MonthGoals({ year, month, alone }: { year: number; month: number; alone?: boolean }) {
  const s = useStore();
  const today = useToday();
  const at = monthKey({ year, month });
  const name = monthName(year, month, yearOf(today));
  const mine = s.goals.filter((g) => g.month === month && g.year === year).sort((a, b) => a.order - b.order);
  const left = at === today.slice(0, 7) ? s.goals.filter((g) => g.month && monthKey(g) < at && goalProgress(g, s).ratio < 1).sort((a, b) => monthKey(a).localeCompare(monthKey(b)) || a.order - b.order) : [];
  const met = mine.filter((g) => goalProgress(g, s).ratio >= 1).length;
  const bring = (list: Goal[]) => undoable(list.length > 1 ? `انتقلوا لـ${name}` : `انتقل لـ${name}`, () => list.forEach((g) => s.patch('goals', g.id, { year, month })));
  // One line is enough to add it: how it is measured can come later.
  const add = <NewLine label={`هدف لـ${name}`} onAdd={(title) => s.add('goals', { title, year, month, measure: 'tick' })} />;
  return (
    <>
      <section className={alone ? '' : 'group'}>
        {!alone && <h2><Link to={`/goals/${at}`}>أهداف {name}</Link>{mine.length > 0 && <span>{num(met)} من {num(mine.length)}</span>}</h2>}
        {alone && add}
        {alone && !mine.length && <Empty title={`ما في أهداف لـ${name} لسا.`}>شو الشي يلي لو خلص هالشهر بتكون مبسوط؟ اكتبه فوق.</Empty>}
        {mine.length > 0 && <ul className={`card ${alone ? 'goals-alone' : ''}`}>{mine.map((g) => <GoalRow key={g.id} g={g} />)}</ul>}
        {!alone && add}
      </section>
      {left.length > 0 && (
        <section className="group late-group">
          <h2>باقي من شهور قبل <span>{num(left.length)}</span>{left.length > 1 && <button className="btn small quiet" onClick={() => bring(left)}>كلهم لهالشهر</button>}</h2>
          <ul className="card">{left.map((g) => <GoalRow key={g.id} g={g} from><button className="btn small quiet" onClick={() => bring([g])}><CornerDownLeft aria-hidden />لهالشهر</button></GoalRow>)}</ul>
        </section>
      )}
    </>
  );
}

const QUARTERS = ['', 'الربع الأول', 'الربع التاني', 'الربع التالت', 'الربع الرابع'];

export function GoalRow({ g, from, children }: { g: Goal; from?: boolean; children?: ReactNode }) {
  const s = useStore();
  const today = useToday();
  const area = useArea(g);
  const { value, target, ratio } = goalProgress(g, s);
  const pace = goalPace(g, today);
  const linked = s.projects.filter((p) => p.goalId === g.id && p.status !== 'done').length;
  const tick = g.measure === 'tick';
  return (
    <li className={`goal ${tick ? 'is-tick' : ''} ${tick && g.done ? 'is-done' : ''}`}>
      {tick && <Tick on={!!g.done} label={`تحقّق: ${g.title}`} color={area && areaColor(area)} onToggle={() => { if (!g.done) knock(); s.patch('goals', g.id, { done: !g.done || undefined }); }} />}
      <button className="goal-open" onClick={() => openSheet({ type: 'goal', id: g.id })}>
        <strong className="row-title">{g.title}</strong>
        <span className="goal-value">{goalText(g, value, target)}</span>
        {!tick && <Progress ratio={ratio} pace={pace} color={areaColor(area)} label={g.title} />}
        <span className="row-meta">
          <Pace g={g} ratio={ratio} pace={pace} />
          {from && g.month && <span>من {MONTHS[g.month - 1]}</span>}
          {g.quarter && !g.month && <span>{QUARTERS[g.quarter]}</span>}
          {g.month && area && <span className="tag" style={{ '--c': areaColor(area) } as CSSProperties}>{area.name}</span>}
          {linked > 0 && <span>{count(linked, 'مشروع واحد', 'مشروعين', 'مشاريع')}</span>}
        </span>
      </button>
      {g.measure === 'number' && target > 0 && ratio < 1 && (
        <button className="icon-btn solid" aria-label={`زيد واحد: ${g.title}`} onClick={() => s.patch('goals', g.id, { current: value + 1 })}><Plus /></button>
      )}
      {children}
    </li>
  );
}

function Pace({ g, ratio, pace }: { g: Goal; ratio: number; pace: number }) {
  const today = useToday();
  if (ratio >= 1) return <span className="good"><Check aria-hidden />تحقّق</span>;
  if (pace === 0) return <span>لسا ما بلّش وقته</span>;
  const end = goalSpan(g)[1];
  if (end < today) return <span className="late">خلص وقته</span>;
  // What is only done or not cannot be behind: it has so many days left.
  if (g.measure === 'tick') return <span>{end === today ? 'آخر يوم' : `ضل ${count(diffDays(today, end), 'يوم', 'يومين', 'أيام')}`}</span>;
  return ratio >= pace - 0.05 ? <span className="good">ماشي عالخطة</span> : <span className="late">متأخر عن الخطة</span>;
}

export function GoalSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const s = useStore();
  const today = useToday();
  const go = useNavigate();
  const items = useItems();
  const g = s.goals.find((x) => x.id === id);
  const area = useArea(g ?? {});
  if (!g) return null;
  const set = (c: Partial<Goal>) => s.patch('goals', id, c);
  const { value, target, ratio } = goalProgress(g, s);
  const projects = s.projects.filter((p) => p.goalId === id);
  const tasks = items.filter((i) => i.goalId === id);
  const steps = g.steps ?? [];
  const number = (v: string) => Math.max(0, Math.min(1e9, Number(v.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/\D/g, '')) || 0));
  return (
    <Sheet title={`هدف ${g.month ? monthName(g.year, g.month, yearOf(today)) : num(g.year)}`} onClose={onClose} footer={(close) => <button className="btn danger" onClick={() => close(() => undoable('انحذف الهدف', () => s.remove('goals', id)))}>احذف الهدف</button>}>
      <AutoText className="title" value={g.title} required onSave={(title) => set({ title })} aria-label="الهدف" />
      <div className="goal-now">
        <span className="goal-value">{goalText(g, value, target)}</span>
        <Pace g={g} ratio={ratio} pace={goalPace(g, today)} />
        {g.measure !== 'tick' && <Progress ratio={ratio} pace={goalPace(g, today)} color={areaColor(area)} label="التقدّم" />}
        {g.measure === 'tick' && <button className="btn small" onClick={() => set({ done: !g.done || undefined })}>{g.done ? 'لسا ما خلص' : 'تحقّق'}</button>}
      </div>
      <Field label="ليش هالهدف مهم إلك؟"><AutoText className="notes" value={g.why ?? ''} placeholder="بترجع لهالجملة لما تخف الهمّة." onSave={(why) => set({ why: why || undefined })} /></Field>
      <Field label="كيف بتقيسه؟" group>
        <Choice label="كيف بتقيسه" value={g.measure} onChange={(measure) => set({ measure })} options={[['tick', 'خلص أو لأ'], ['steps', 'خطوات'], ['number', 'رقم'], ['habit', 'عادة']]} />
      </Field>
      {g.measure === 'steps' && <StepList
        label="خطوة" steps={steps} color={areaColor(area)} isOn={(x) => x.done} onChange={(next) => set({ steps: next })}
        onToggle={(sid) => set({ steps: steps.map((x) => (x.id === sid ? { ...x, done: !x.done } : x)) })}
      />}
      {g.measure === 'number' && (
        <div className="fields">
          <Field label="وصلت لـ"><input className="input" inputMode="numeric" value={num(g.current ?? 0)} onChange={(e) => set({ current: number(e.target.value) })} /></Field>
          <Field label="الهدف"><input className="input" inputMode="numeric" value={num(g.target ?? 0)} onChange={(e) => set({ target: number(e.target.value) })} /></Field>
          <Field label="الوحدة"><input className="input" value={g.unit ?? ''} maxLength={20} placeholder="كتاب" onChange={(e) => set({ unit: e.target.value || undefined })} /></Field>
        </div>
      )}
      {g.measure === 'habit' && (
        <div className="fields">
          <Field label="العادة">
            <select className="input" value={g.habitId ?? ''} onChange={(e) => set({ habitId: e.target.value || undefined })}>
              <option value="">اختار عادة</option>{s.habits.map((h) => <option key={h.id} value={h.id}>{h.title}</option>)}
            </select>
          </Field>
          <Field label={g.month ? 'كم مرة بالشهر؟' : 'كم مرة بالسنة؟'}><input className="input" inputMode="numeric" value={num(g.target ?? 0)} onChange={(e) => set({ target: number(e.target.value) })} /></Field>
        </div>
      )}
      <Field label="لإيمتى؟" group>
        <Choice
          label="هدف سنة أو شهر" value={g.month ? 'month' : 'year'} options={[['year', `سنة ${num(g.year)}`], ['month', 'شهر واحد']]}
          onChange={(v) => set({ quarter: undefined, month: v === 'month' ? (g.year === yearOf(today) ? monthOf(today) + 1 : 1) : undefined })}
        />
        {g.month
          ? <select className="input" aria-label="أي شهر" value={g.month} onChange={(e) => set({ month: Number(e.target.value) })}>{MONTHS.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}</select>
          : <Choice label="لإيمتى" value={g.quarter ?? 0} onChange={(q) => set({ quarter: (q || undefined) as Goal['quarter'] })} options={[[0, 'كل السنة'], [1, 'آذار'], [2, 'حزيران'], [3, 'أيلول'], [4, 'كانون الأول']]} />}
      </Field>
      <Field label="الجانب من حياتك" group><AreaPick value={g.areaId} onChange={(areaId) => set({ areaId })} /></Field>
      <Field label="المشاريع يلي بتوصلك إله" group>
        <ul className="plain">
          {projects.map((p) => <li key={p.id}><button className="link" onClick={() => { onClose(); go(`/projects/${p.id}`); }}><Target aria-hidden />{p.title}</button></li>)}
          {tasks.map((t) => <li key={t.id}><button className="link" onClick={() => openSheet({ type: 'item', id: t.id })}><ArrowDownToLine aria-hidden />{t.title}</button></li>)}
        </ul>
        <button className="btn small quiet" onClick={() => { const p = s.add('projects', { title: g.title, goalId: id, status: 'active' }); onClose(); go(`/projects/${p}`); }}><CalendarRange aria-hidden />اعمل مشروع لهالهدف</button>
      </Field>
    </Sheet>
  );
}
