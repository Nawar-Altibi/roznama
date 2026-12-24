import { Check, Flame, Minus, Plus } from 'lucide-react';
import { useState, type CSSProperties, type FormEvent } from 'react';
import type { Habit, ISO } from '../types';
import { addDays, count, DAYS, DAYS_SHORT, dayOf, fmtDay, fmtRange, num, startOfWeek, weekDays, weekday } from '../lib/dates';
import { bestStreak, habitDue, habitMet, habitRate, streak } from '../lib/plan';
import { openSheet, undoable, useStore } from '../store';
import { AreaPick, areaColor, AutoText, DayToggles, Empty, Field, Head, Pager, Sheet, useArea, useToday } from '../ui';

const pct = (r: number | null) => (r === null ? '–' : `${num(Math.round(r * 100))}٪`);
const days = (n: number) => count(n, 'يوم', 'يومين', 'أيام');

/** A tap adds one; a tap on a finished day clears it. */
function HabitMark({ habit: h, on, locked, big }: { habit: Habit; on: ISO; locked?: boolean; big?: boolean }) {
  const n = useStore((s) => s.logs[h.id]?.[on] ?? 0);
  const log = useStore((s) => s.logHabit);
  const met = n >= h.times;
  return (
    <button
      className={`mark ${met ? 'met' : ''} ${big ? 'big' : ''}`} disabled={locked}
      aria-label={`${h.title}، ${DAYS[weekday(on)]} ${fmtDay(on)}: ${num(n)} من ${num(h.times)}`} aria-pressed={met}
      onClick={() => log(h.id, on, met ? 0 : n + 1)}
    >
      <i style={{ transform: `scaleY(${Math.min(1, n / h.times)})` }} />
      {met ? <Check aria-hidden /> : h.times > 1 && n > 0 ? <span>{num(n)}</span> : null}
    </button>
  );
}

export function HabitLine({ habit: h, on, locked }: { habit: Habit; on: ISO; locked?: boolean }) {
  const logs = useStore((s) => s.logs);
  const today = useToday();
  const area = useArea(h);
  const run = streak(h, logs, today);
  return (
    <li style={{ '--c': areaColor(area) } as CSSProperties}>
      <HabitMark habit={h} on={on} locked={locked} />
      <button className="row-body" onClick={() => openSheet({ type: 'habit', id: h.id })}>
        <span className="row-title">{h.title}</span>
        {h.times > 1 && <span className="row-meta">{num(logs[h.id]?.[on] ?? 0)} من {num(h.times)} {h.unit}</span>}
      </button>
      {run > 1 && <span className="run" title={`${days(run)} ورا بعض`}><Flame aria-hidden />{num(run)}</span>}
    </li>
  );
}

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
  const { habits, settings } = useStore();
  const [at, setAt] = useState(today);
  const week = weekDays(at, settings.weekStart);
  const live = habits.filter((h) => !h.archived).sort((a, b) => a.order - b.order);
  const old = habits.filter((h) => h.archived);
  const isNow = week.includes(today);
  return (
    <div className="narrow">
      <Head title="العادات" sub={isNow ? undefined : fmtRange(week[0], week[6])}>
        <Pager what="الأسبوع" onMove={(n) => setAt(addDays(at, n * 7))} onNow={() => setAt(today)} isNow={isNow} nowLabel="هالأسبوع" />
      </Head>
      <NewHabit />
      {live.length > 0 ? (
        <div className="matrix-wrap">
          <table className="matrix">
            <thead>
              <tr>
                <th scope="col"><span className="sr">العادة</span></th>
                {week.map((d) => <th scope="col" key={d} className={d === today ? 'now' : ''}><span>{DAYS_SHORT[weekday(d)]}</span><b>{num(dayOf(d))}</b></th>)}
                <th scope="col" className="wide-only">آخر ٣٠ يوم</th>
                <th scope="col">ورا بعض</th>
              </tr>
            </thead>
            <tbody>{live.map((h) => <HabitRow key={h.id} h={h} week={week} />)}</tbody>
          </table>
        </div>
      ) : (
        <Empty title="ما في عادات لسا.">ابدأ بوحدة صغيرة بتقدر تعملها كل يوم، متل «١٠ صفحات قراءة».</Empty>
      )}
      {old.length > 0 && (
        <details className="group done-group"><summary>عادات موقّفة <span>{num(old.length)}</span></summary>
          <ul className="plain">{old.map((h) => <li key={h.id}><button className="link" onClick={() => openSheet({ type: 'habit', id: h.id })}>{h.title}</button></li>)}</ul>
        </details>
      )}
    </div>
  );
}

function HabitRow({ h, week }: { h: Habit; week: ISO[] }) {
  const area = useArea(h);
  const logs = useStore((s) => s.logs);
  const today = useToday();
  const run = streak(h, logs, today);
  return (
    <tr style={{ '--c': areaColor(area) } as CSSProperties}>
      <th scope="row"><button className="row-body" onClick={() => openSheet({ type: 'habit', id: h.id })}><span className="row-title">{h.title}</span>{area && <span className="row-meta"><span className="tag">{area.name}</span></span>}</button></th>
      {week.map((d) => <td key={d} className={d === today ? 'now' : ''}>{habitDue(h, d) || (logs[h.id]?.[d] ?? 0) > 0 ? <HabitMark habit={h} on={d} locked={d > today} big /> : <span className="off" title="مو من أيامها" />}</td>)}
      <td className="wide-only">{pct(habitRate(h, logs, addDays(today, -29), today))}</td>
      <td>{run > 0 ? <span className="run"><Flame aria-hidden />{num(run)}</span> : <span className="muted">–</span>}</td>
    </tr>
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
      <Field label="المجال" group><AreaPick value={h.areaId} onChange={(areaId) => set({ areaId })} /></Field>
    </Sheet>
  );
}
