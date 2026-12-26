import { Check, ChevronDown, Ellipsis, Flame, Minus, Plus } from 'lucide-react';
import { useState, type CSSProperties, type FormEvent } from 'react';
import type { Habit, ISO } from '../types';
import { addDays, count, DAYS, DAYS_SHORT, dayOf, fmtDay, fmtRange, num, startOfWeek, weekDays, weekday } from '../lib/dates';
import { bestStreak, habitDue, habitMet, habitRate, streak } from '../lib/plan';
import { type Grip, Handle, Sorted, Sorter, SortHint, useGrip } from '../sort';
import { openSheet, undoable, useStore } from '../store';
import { AreaPick, areaColor, AutoText, DayToggles, Empty, Field, Flick, Head, knock, Pager, Sheet, useArea, useMedia, usePop, useToday, WIDE } from '../ui';

const pct = (r: number | null) => (r === null ? '–' : `${num(Math.round(r * 100))}٪`);
const days = (n: number) => count(n, 'يوم', 'يومين', 'أيام');

/** A tap adds one; a tap on a finished day clears it. */
function HabitMark({ habit: h, on, locked, big }: { habit: Habit; on: ISO; locked?: boolean; big?: boolean }) {
  const n = useStore((s) => s.logs[h.id]?.[on] ?? 0);
  const log = useStore((s) => s.logHabit);
  const met = n >= h.times;
  const [pop, burst, burstEnd] = usePop();
  return (
    <span className={`mark-box ${pop}`} onAnimationEnd={burstEnd}><button
      className={`mark ${met ? 'met' : ''} ${big ? 'big' : ''}`} disabled={locked}
      aria-label={`${h.title}، ${DAYS[weekday(on)]} ${fmtDay(on)}: ${num(n)} من ${num(h.times)}`} aria-pressed={met}
      onClick={() => { burst(n + 1 === h.times); log(h.id, on, met ? 0 : n + 1); }}
    >
      <i style={{ transform: `scaleY(${Math.min(1, n / h.times)})` }} />
      {met ? <Check aria-hidden /> : h.times > 1 && n > 0 ? <span>{num(n)}</span> : null}
    </button></span>
  );
}

/** The whole tile is the button, and it fills up as the habit is done. */
function HabitTile({ habit: h, on, locked, grip }: { habit: Habit; on: ISO; locked?: boolean; grip?: Grip }) {
  const logs = useStore((s) => s.logs);
  const log = useStore((s) => s.logHabit);
  const today = useToday();
  const area = useArea(h);
  const n = logs[h.id]?.[on] ?? 0;
  const met = n >= h.times;
  const run = streak(h, logs, today);
  const [pop, burst, burstEnd] = usePop();
  return (
    <li ref={grip?.ref} className={`${met ? 'met' : ''} ${grip?.className ?? ''}`} style={{ '--c': areaColor(area), ...grip?.style } as CSSProperties} {...grip?.on}>
      <button className="fill" disabled={locked} aria-pressed={met} aria-label={`${h.title}: ${num(n)} من ${num(h.times)}`} onClick={() => { knock(); burst(n + 1 === h.times); log(h.id, on, met ? 0 : n + 1); }}>
        <i style={{ transform: `scaleX(${Math.min(1, n / h.times)})` }} />
      </button>
      <strong>{h.title}</strong>
      <span>
        {met ? <span className={`tick-box ${pop}`} onAnimationEnd={burstEnd}><Check className="tick-mark" aria-hidden /></span> : null}
        {h.times > 1 ? `${num(n)} من ${num(h.times)} ${h.unit ?? ''}` : met ? 'خلصت' : 'لسا'}
        {run > 1 && <span className="run" title={`${days(run)} ورا بعض`}><Flame aria-hidden />{num(run)}</span>}
      </span>
      <button className="icon-btn" aria-label={`تفاصيل: ${h.title}`} onClick={() => openSheet({ type: 'habit', id: h.id })}><Ellipsis /></button>
    </li>
  );
}

/** The habits of a day, side by side, in the order they were put in. */
export function HabitTiles({ habits, ...rest }: { habits: Habit[]; on: ISO; locked?: boolean }) {
  const arrange = useStore((s) => s.arrange);
  const of = (id: string) => habits.find((h) => h.id === id);
  return (
    <Sorter grid lists={{ habits: habits.map((h) => h.id) }} onDrop={(_, __, ids) => arrange('habits', ids)} lift={(id) => { const h = of(id); return h && <ul className="habit-tiles"><HabitTile habit={h} {...rest} /></ul>; }}>
      <ul className="habit-tiles"><Sorted list="habits">{(id) => { const h = of(id); return h && <MovingTile key={id} habit={h} {...rest} />; }}</Sorted></ul>
    </Sorter>
  );
}
const MovingTile = (props: { habit: Habit; on: ISO; locked?: boolean }) => <HabitTile {...props} grip={useGrip(props.habit.id)} />;

export function NewHabit({ placeholder = 'عادة جديدة…' }: { placeholder?: string }) {
  const add = useStore((s) => s.add);
  const today = useToday();
  const [title, setTitle] = useState('');
  return (
    <form className="quick" onSubmit={(e: FormEvent) => {
      e.preventDefault();
      if (!title.trim()) return;
      const id = add('habits', { title: title.trim(), days: [0, 1, 2, 3, 4, 5, 6], times: 1, start: today });
      setTitle('');
      openSheet({ type: 'habit', id });
    }}>
      <div className="quick-line"><Plus aria-hidden /><input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder={placeholder} aria-label="عادة جديدة" />{title.trim() && <button className="btn small">ضيف</button>}</div>
    </form>
  );
}

export function Habits() {
  const today = useToday();
  const wide = useMedia(WIDE);
  const { habits, settings, arrange } = useStore();
  const [at, setAt] = useState(today);
  const week = weekDays(at, settings.weekStart);
  const live = habits.filter((h) => !h.archived).sort((a, b) => a.order - b.order);
  const old = habits.filter((h) => h.archived);
  const isNow = week.includes(today);
  const move = (n: 1 | -1) => setAt(addDays(at, n * 7));
  const of = (id: string) => live.find((h) => h.id === id);
  const lists = { habits: live.map((h) => h.id) };
  const drop = (_: string, __: string, ids: string[]) => arrange('habits', ids);
  return (
    <div className="narrow">
      <Head title="العادات" sub={isNow ? undefined : fmtRange(week[0], week[6])}>
        <Pager what="الأسبوع" onMove={move} onNow={() => setAt(today)} isNow={isNow} nowLabel="هالأسبوع" />
      </Head>
      {wide && <NewHabit />}
      {!wide && live.length > 0 && (
        <>
          <Flick className="days habit-days fillet" onMove={move}>
            <div className="days-in" aria-hidden>{week.map((d) => <span key={d} className={d === today ? 'now' : ''}><span>{DAYS_SHORT[weekday(d)]}</span><b>{num(dayOf(d))}</b></span>)}</div>
          </Flick>
          <Sorter lists={lists} onDrop={drop} lift={(id) => { const h = of(id); return h && <ul className="habit-cards"><HabitCard h={h} week={week} /></ul>; }}>
            <ul className="habit-cards"><Sorted list="habits">{(id) => { const h = of(id); return h && <MovingCard key={id} h={h} week={week} />; }}</Sorted></ul>
          </Sorter>
          {live.length > 1 && <SortHint what="أي عادة" />}
        </>
      )}
      {wide && live.length > 0 && (
        <Sorter lists={lists} onDrop={drop} lift={(id) => <div className="held">{of(id)?.title}</div>}><div className="matrix-wrap">
          <table className="matrix">
            <thead>
              <tr>
                <th scope="col"><span className="sr">العادة</span></th>
                {week.map((d) => <th scope="col" key={d} className={d === today ? 'now' : ''}><span>{DAYS_SHORT[weekday(d)]}</span><b>{num(dayOf(d))}</b></th>)}
                <th scope="col">آخر ٣٠ يوم</th>
                <th scope="col">ورا بعض</th>
              </tr>
            </thead>
            <tbody><Sorted list="habits">{(id) => { const h = of(id); return h && <HabitRow key={id} h={h} week={week} />; }}</Sorted></tbody>
          </table>
        </div></Sorter>
      )}
      {!live.length && <Empty title="ما في عادات لسا.">ابدأ بوحدة صغيرة بتقدر تعملها كل يوم، متل «١٠ صفحات قراءة».</Empty>}
      {!wide && <NewHabit />}
      {old.length > 0 && (
        <details className="group done-group"><summary><ChevronDown aria-hidden />عادات موقّفة <span>{num(old.length)}</span></summary>
          <ul className="plain">{old.map((h) => <li key={h.id}><button className="link" onClick={() => openSheet({ type: 'habit', id: h.id })}>{h.title}</button></li>)}</ul>
        </details>
      )}
    </div>
  );
}

const Mark = ({ h, d }: { h: Habit; d: ISO }) => {
  const logged = useStore((s) => (s.logs[h.id]?.[d] ?? 0) > 0);
  const today = useToday();
  return habitDue(h, d) || logged ? <HabitMark habit={h} on={d} locked={d > today} big /> : <span className="off" title="مو من أيامها" />;
};

function HabitRow({ h, week }: { h: Habit; week: ISO[] }) {
  const area = useArea(h);
  const logs = useStore((s) => s.logs);
  const today = useToday();
  const run = streak(h, logs, today);
  const grip = useGrip(h.id);
  return (
    <tr ref={grip.ref} className={grip.className} style={{ '--c': areaColor(area), ...grip.style } as CSSProperties} {...grip.on}>
      <th scope="row"><Handle grip={grip} label={h.title} /><button className="row-body" onClick={() => openSheet({ type: 'habit', id: h.id })}><span className="row-title">{h.title}</span>{area && <span className="row-meta"><span className="tag">{area.name}</span></span>}</button></th>
      {week.map((d) => <td key={d} className={d === today ? 'now' : ''}><Mark h={h} d={d} /></td>)}
      <td><MonthStrip h={h} />{pct(habitRate(h, logs, addDays(today, -29), today))}</td>
      <td>{run > 0 ? <span className="run"><Flame aria-hidden />{num(run)}</span> : <span className="muted">–</span>}</td>
    </tr>
  );
}

/** The last thirty days, a bar for each: as tall as what was done of it. */
function MonthStrip({ h }: { h: Habit }) {
  const logs = useStore((s) => s.logs[h.id]);
  const today = useToday();
  return <div className="month-strip" aria-hidden>{Array.from({ length: 30 }, (_, i) => <i key={i} style={{ '--p': Math.min(1, (logs?.[addDays(today, i - 29)] ?? 0) / h.times) } as CSSProperties} />)}</div>;
}

/** A habit's week on a phone: seven marks under the seven days in the bar. */
const MovingCard = (props: { h: Habit; week: ISO[] }) => <HabitCard {...props} grip={useGrip(props.h.id)} />;
function HabitCard({ h, week, grip }: { h: Habit; week: ISO[]; grip?: Grip }) {
  const area = useArea(h);
  const logs = useStore((s) => s.logs);
  const today = useToday();
  const run = streak(h, logs, today);
  return (
    <li ref={grip?.ref} className={grip?.className} style={{ '--c': areaColor(area), ...grip?.style } as CSSProperties} {...grip?.on}>
      <button className="row-body" onClick={() => openSheet({ type: 'habit', id: h.id })}>
        <span className="row-title">{h.title}</span>
        <span className="row-meta">{area && <span className="tag">{area.name}</span>}{h.times > 1 && <span>{num(h.times)} {h.unit ?? 'مرات'} باليوم</span>}</span>
      </button>
      {run > 0 && <span className="run" title={`${days(run)} ورا بعض`}><Flame aria-hidden />{num(run)}</span>}
      <div className="marks">{week.map((d) => <span key={d} className={d === today ? 'now' : ''}><Mark h={h} d={d} /></span>)}</div>
    </li>
  );
}

/** Half a year of one habit, a column per week. */
function Heatmap({ h }: { h: Habit }) {
  const { logs, settings } = useStore();
  const today = useToday();
  const start = addDays(startOfWeek(today, settings.weekStart), -25 * 7);
  const cells = Array.from({ length: 26 * 7 }, (_, i) => addDays(start, i));
  return (
    <div className="heat" role="img" aria-label={`آخر ٦ أشهر: ${pct(habitRate(h, logs, start, today))} من الأيام المطلوبة`}>
      {cells.map((d) => {
        const n = logs[h.id]?.[d] ?? 0;
        const state = d > today ? 'later' : habitMet(h, logs, d) ? 'met' : n > 0 ? 'some' : habitDue(h, d) ? 'miss' : 'off';
        return <i key={d} className={state} title={`${DAYS[weekday(d)]} ${fmtDay(d)}: ${num(n)} من ${num(h.times)}`} />;
      })}
    </div>
  );
}

export function HabitSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const h = useStore((s) => s.habits.find((x) => x.id === id));
  const { patch, remove, logs } = useStore();
  const reminding = useStore((s) => s.settings.remind);
  const today = useToday();
  const area = useArea(h ?? {});
  if (!h) return null;
  const set = (c: Partial<Habit>) => patch('habits', id, c);
  return (
    <Sheet title="العادة" onClose={onClose} footer={(close) => (
      <>
        <button className="btn quiet" onClick={() => close(() => set({ archived: !h.archived }))}>{h.archived ? 'رجّعها' : 'وقّفها'}</button>
        <button className="btn danger" onClick={() => close(() => undoable('انحذفت العادة وسجلّها', () => remove('habits', id)))}>احذف</button>
      </>
    )}>
      <AutoText className="title" value={h.title} required onSave={(title) => set({ title })} aria-label="اسم العادة" />
      <div style={{ '--c': areaColor(area) } as CSSProperties}>
        <dl className="facts">
          <div><dt>ورا بعض هلأ</dt><dd>{days(streak(h, logs, today)).replace(/^يوم$/, 'يوم واحد')}</dd></div>
          <div><dt>أطول مرة</dt><dd>{days(bestStreak(h, logs, today)).replace(/^يوم$/, 'يوم واحد')}</dd></div>
          <div><dt>آخر ٣٠ يوم</dt><dd>{pct(habitRate(h, logs, addDays(today, -29), today))}</dd></div>
        </dl>
        <Heatmap h={h} />
      </div>
      <Field label="أي أيام؟" group><DayToggles value={h.days} onChange={(d) => { if (d.length) set({ days: d }); }} /></Field>
      <Field label="كم مرة باليوم؟" group>
        <div className="stepper">
          <button className="icon-btn" aria-label="نقّص" disabled={h.times <= 1} onClick={() => set({ times: h.times - 1 })}><Minus /></button>
          <output>{num(h.times)}</output>
          <button className="icon-btn" aria-label="زيد" disabled={h.times >= 50} onClick={() => set({ times: h.times + 1 })}><Plus /></button>
          {h.times > 1 && <input className="input" value={h.unit ?? ''} maxLength={20} onChange={(e) => set({ unit: e.target.value || undefined })} placeholder="شو الوحدة؟ مثلاً كاسة" aria-label="الوحدة" />}
        </div>
      </Field>
      <Field label="ذكّرني الساعة">
        <input className="input" type="time" value={h.at ?? ''} onChange={(e) => set({ at: e.target.value || undefined })} />
      </Field>
      {h.at && !reminding && <p className="muted">التذكيرات مطفية على هالجهاز. شغّلها من الإعدادات.</p>}
      <Field label="الجانب من حياتك" group><AreaPick value={h.areaId} onChange={(areaId) => set({ areaId })} /></Field>
    </Sheet>
  );
}
