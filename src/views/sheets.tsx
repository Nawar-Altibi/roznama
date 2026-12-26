import { CalendarCheck, Hourglass, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ISO, Item, Repeat } from '../types';
import { addDays, count, fmtFull, fmtLength, fmtRange, num, startOfWeek, weekday, weekDays } from '../lib/dates';
import { dayScore, goalSpan, habitDue, habitMet, habitsOf, isDone, itemsOn, occursOn, stepDone, toggleStep } from '../lib/plan';
import { openSheet, undoable, useStore, useUi } from '../store';
import { AreaPick, areaColor, AutoText, Choice, DayToggles, Field, RankPick, Sheet, StepList, useArea, useToday, WhenPick } from '../ui';
import { repeatText } from '../quick-add';
import { useItems } from '../google';
import { EventSheet } from './google';
import { goalName, GoalSheet } from './plan';
import { HabitSheet } from './habits';
import { AimSheet, DoneSheet, NewBookSheet } from './books';
import { NewEpisodeSheet } from './podcasts';
import { GroupSheet } from './notes';
import { Photos } from './photos';
import { AlertPick } from './reminders';
import { MOODS } from './day';

export function Sheets() {
  const s = useUi((u) => u.sheet);
  const close = () => openSheet(null);
  if (!s) return null;
  switch (s.type) {
    case 'item': return <AnySheet key={s.id} id={s.id} on={s.on} onClose={close} />;
    case 'goal': return <GoalSheet key={s.id} id={s.id} onClose={close} />;
    case 'habit': return <HabitSheet key={s.id} id={s.id} onClose={close} />;
    case 'close-day': return <CloseDay on={s.on} onClose={close} />;
    case 'note-group': return <GroupSheet key={s.id} id={s.id} onClose={close} />;
    case 'new-book': return <NewBookSheet state={s.state} onClose={close} />;
    case 'book-done': return <DoneSheet key={s.id} id={s.id} onClose={close} />;
    case 'new-episode': return <NewEpisodeSheet {...s} onClose={close} />;
    case 'reading-aim': return <AimSheet onClose={close} />;
    case 'review': return <Review key={s.week} week={s.week} onClose={close} />;
    default: return null;
  }
}

function AnySheet({ id, on, onClose }: { id: string; on?: ISO; onClose: () => void }) {
  const item = useItems().find((i) => i.id === id);
  return item?.google ? <EventSheet item={item} onClose={onClose} /> : <ItemSheet id={id} on={on} onClose={onClose} />;
}

const LENGTHS = [15, 30, 45, 60, 90, 120, 180, 240, 360, 480];

function ItemSheet({ id, on, onClose }: { id: string; on?: ISO; onClose: () => void }) {
  const s = useStore();
  const today = useToday();
  const item = s.items.find((i) => i.id === id);
  const area = useArea(item ?? {});
  if (!item) return null;
  const set = (c: Partial<Item>) => s.patch('items', id, c);
  const day = on ?? item.date ?? today;
  const isEvent = item.kind === 'event';
  const { hidden } = s.settings;
  const mode = item.repeat?.every ?? 'none';
  const setRepeat = (every: Repeat['every'] | 'none') => {
    if (every === 'none') { set({ repeat: undefined, doneDays: undefined, skip: undefined }); return; }
    const date = item.date ?? today;
    set({ date, week: undefined, doneOn: undefined, repeat: every === 'week' ? { every, days: [weekday(date)] } : { every } });
  };
  return (
    <Sheet title={isEvent ? 'الموعد' : 'المهمة'} onClose={onClose} footer={(close) => (
      <>
        {!isEvent && <button className="btn" onClick={() => close(() => s.toggleItem(id, day))}>{isDone(item, day) ? 'رجّعها مفتوحة' : 'خلّصتها'}</button>}
        <span className="grow" />
        {item.repeat && <button className="btn quiet" onClick={() => close(() => undoable('انشالت بهاليوم بس', () => set({ skip: [...(item.skip ?? []), day] })))}>شيلها هاليوم بس</button>}
        <button className="btn danger" onClick={() => close(() => undoable(isEvent ? 'انحذف الموعد' : 'انحذفت المهمة', () => s.remove('items', id)))}><Trash2 aria-hidden />احذف</button>
      </>
    )}>
      <AutoText className="title" value={item.title} required onSave={(title) => set({ title })} aria-label="العنوان" />
      <div className="chips">
        <Choice label="النوع" value={item.kind} options={[['task', 'مهمة'], ['event', 'موعد']]} onChange={(kind) => set(kind === 'event' ? { kind, date: item.date ?? today, week: undefined, doneOn: undefined } : { kind })} />
        {item.date && <button className="chip" aria-pressed={!!item.countdown} onClick={() => set({ countdown: !item.countdown || undefined })}><Hourglass aria-hidden />عدّ تنازلي</button>}
      </div>
      {!isEvent && (
        <Field label="الأولوية" group>
          <RankPick item={item} onChange={set} />
          {item.star && <p className="muted">بتطلع أول اليوم، تحت «أهم شي».</p>}
        </Field>
      )}
      {(!isEvent || !!item.steps?.length) && (
        <Field label="مهام فرعية" group>
          <StepList
            label="مهمة فرعية" steps={item.steps ?? []} color={area && areaColor(area)} isOn={(x) => stepDone(item, x, day)}
            onToggle={(sid) => set({ steps: toggleStep(item, sid, day) })} onChange={(steps) => set({ steps: steps.length ? steps : undefined })}
          />
          {item.repeat && !!item.steps?.length && <p className="muted">بترجع فاضية كل مرة بتتكرر فيها المهمة.</p>}
        </Field>
      )}
      <Field label={item.repeat ? 'من إيمتى؟' : 'إيمتى؟'} group>
        <WhenPick date={item.date} week={item.week} onChange={(v) => {
          // Events and repeats have to start on a real day.
          if ((isEvent || item.repeat) && !v.date) return;
          set(item.repeat?.days && v.date ? { ...v, repeat: { every: 'week', days: [...new Set([...item.repeat.days, weekday(v.date)])].sort() } } : v);
        }} />
      </Field>
      <div className="fields">
        <Field label="الساعة"><input className="input" type="time" value={item.time ?? ''} onChange={(e) => set({ time: e.target.value || undefined, ...(e.target.value && !item.date ? { date: today, week: undefined } : {}) })} /></Field>
        <Field label="المدة">
          <select className="input" value={item.minutes ?? ''} onChange={(e) => set({ minutes: Number(e.target.value) || undefined })}>
            <option value="">مو محددة</option>
            {[...new Set([...LENGTHS, ...(item.minutes ? [item.minutes] : [])])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{fmtLength(m)}</option>)}
          </select>
        </Field>
      </div>
      {item.date && <AlertPick item={item} onChange={(alerts) => set({ alerts })} />}
      <Field label="بتتكرر؟" group>
        <Choice label="التكرار" value={mode} onChange={setRepeat} options={[['none', 'لأ'], ['day', 'يومي'], ['week', 'أسبوعي'], ['month', 'شهري'], ['year', 'سنوي']]} />
        {item.repeat?.every === 'week' && <DayToggles value={item.repeat.days ?? [weekday(item.date!)]} onChange={(days) => { if (days.length) set({ repeat: { every: 'week', days } }); }} />}
        {item.repeat && <p className="muted">{repeatText(item.repeat)}</p>}
      </Field>
      <div className="fields">
        {(!hidden?.projects || item.projectId) && <Field label="المشروع">
          <select className="input" value={item.projectId ?? ''} onChange={(e) => set({ projectId: e.target.value || undefined })}>
            <option value="">بلا مشروع</option>{s.projects.filter((p) => p.status !== 'done' || p.id === item.projectId).map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
        </Field>}
        {(!hidden?.goals || item.goalId) && <Field label="الهدف">
          <select className="input" value={item.goalId ?? ''} onChange={(e) => set({ goalId: e.target.value || undefined })}>
            <option value="">بلا هدف</option>{s.goals.filter((g) => goalSpan(g)[1] >= today || g.id === item.goalId).map((g) => <option key={g.id} value={g.id}>{goalName(g)}</option>)}
          </select>
        </Field>}
      </div>
      <Field label="الجانب من حياتك" group><AreaPick value={item.areaId ?? area?.id} onChange={(areaId) => set({ areaId })} /></Field>
      <Field label="ملاحظات"><AutoText className="notes" value={item.notes ?? ''} placeholder="تفاصيل، رابط، عنوان…" onSave={(notes) => set({ notes: notes || undefined })} /></Field>
      <Field label="صور" group><Photos value={item.photos} onChange={(photos) => set({ photos })} /></Field>
    </Sheet>
  );
}

/** Deleting something that repeats. */
export function AskDelete() {
  const ask = useUi((s) => s.del);
  const item = useStore((s) => s.items.find((i) => i.id === ask?.id));
  const ref = useRef<HTMLDialogElement>(null);
  const close = () => useUi.setState({ del: null });
  useEffect(() => { if (ask && item && !ref.current?.open) ref.current?.showModal(); }, [ask, item]);
  if (!ask || !item) return null;
  const { patch, remove } = useStore.getState();
  const on = ask.on && occursOn(item, ask.on) ? ask.on : null;
  return (
    <dialog ref={ref} className="palette ask" aria-label="حذف شي بيتكرر" onCancel={close} onPointerDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <p><strong>{item.title}</strong><br /><span className="muted">{item.repeat && repeatText(item.repeat)}</span></p>
      {on && <button className="btn" onClick={() => { close(); undoable('انشالت بهاليوم بس', () => patch('items', item.id, { skip: [...(item.skip ?? []), on] })); }}>شيلها من {fmtFull(on)} بس</button>}
      <button className="btn danger" onClick={() => { close(); undoable('انحذفت بكل أيامها', () => remove('items', item.id)); }}><Trash2 aria-hidden />احذفها بكل أيامها</button>
      <button className="btn quiet" onClick={close}>لا، خليها</button>
    </dialog>
  );
}

/* ---------- ending a day ---------- */

/** What is left, one decision each: tomorrow, later this week, or let it go. */
function Leftovers({ items, tomorrow, week, weekLabel }: { items: Item[]; tomorrow: ISO; week: ISO; weekLabel: string }) {
  const s = useStore();
  return (
    <ul className="leftovers">
      {items.map((i) => (
        <li key={i.id}>
          <span>{i.title}</span>
          <div className="chips tight">
            <button className="chip" onClick={() => s.patch('items', i.id, { date: tomorrow, week: undefined })}>بكرا</button>
            <button className="chip" onClick={() => s.patch('items', i.id, { date: undefined, week })}>{weekLabel}</button>
            <button className="chip" onClick={() => s.remove('items', i.id)}>ما عاد بدي ياها</button>
          </div>
        </li>
      ))}
    </ul>
  );
}

function CloseDay({ on, onClose }: { on: ISO; onClose: () => void }) {
  const s = useStore();
  const { weekStart } = s.settings;
  const entry = s.days[on];
  const left = itemsOn(s.items, on).filter((i) => i.kind === 'task' && !i.repeat && !i.doneOn);
  const missed = habitsOf(s).filter((h) => habitDue(h, on) && !habitMet(h, s.logs, on));
  const { done, total } = dayScore(s, on);
  const tomorrow = addDays(on, 1);
  const lastDay = startOfWeek(tomorrow, weekStart) === tomorrow;
  return (
    <Sheet title="خلّص اليوم" onClose={onClose} footer={(close) => <button className="btn wide" onClick={() => close(() => s.setDay(on, { closed: true }))}><CalendarCheck aria-hidden />اقطع الورقة</button>}>
      <p className="lead">{total ? `خلّصت ${num(done)} من ${num(total)} اليوم.` : 'ما كان في شي مكتوب اليوم.'}</p>
      {left.length > 0 && (
        <Field label={`ضل ${count(left.length, 'مهمة وحدة', 'مهمتين', 'مهام')}. وين نحطهم؟`} group>
          <Leftovers items={left} tomorrow={tomorrow} week={startOfWeek(tomorrow, weekStart)} weekLabel={lastDay ? 'الأسبوع الجاي' : 'خلال الأسبوع'} />
        </Field>
      )}
      {missed.length > 0 && (
        <Field label="عادات ما تعلّمت. نسيت تعلّم شي؟" group>
          <div className="chips">{missed.map((h) => <button key={h.id} className="chip" onClick={() => s.logHabit(h.id, on, h.times)}>{h.title}</button>)}</div>
        </Field>
      )}
      <Field label="كيف كان يومك؟" group>
        <Choice label="كيف كان يومك" value={entry?.mood ?? 0} onChange={(mood) => s.setDay(on, { mood })} options={MOODS.slice(1).map((m, i) => [i + 1, m] as [number, string])} />
      </Field>
      <Field label="شي بدك تتذكره من اليوم"><AutoText className="notes" value={entry?.note ?? ''} placeholder="جملة وحدة بتكفي." onSave={(note) => s.setDay(on, { note: note || undefined })} /></Field>
      <Field label="صور من اليوم" group><Photos value={entry?.photos} onChange={(photos) => s.setDay(on, { photos })} /></Field>
    </Sheet>
  );
}

/* ---------- looking back at a week ---------- */

function Review({ week, onClose }: { week: ISO; onClose: () => void }) {
  const s = useStore();
  const today = useToday();
  const days = weekDays(week, s.settings.weekStart);
  const next = addDays(week, 7);
  const key = `w:${week}`;
  const nextKey = `w:${next}`;
  const past = days.filter((d) => d <= today);
  const tasks = past.flatMap((d) => itemsOn(s.items, d).filter((i) => i.kind === 'task').map((i) => ({ i, d })));
  const doneTasks = tasks.filter(({ i, d }) => isDone(i, d)).length;
  const due = past.flatMap((d) => habitsOf(s).filter((h) => habitDue(h, d)).map((h) => habitMet(h, s.logs, d)));
  const best = past.map((d) => ({ d, ...dayScore(s, d) })).filter((x) => x.done > 0).sort((a, b) => b.done / b.total - a.done / a.total || b.done - a.done)[0];
  const left = s.items.filter((i) => i.kind === 'task' && !i.repeat && !i.doneOn && (i.week === week || (i.date && i.date >= week && i.date < next && i.date <= today)));
  const [start] = useState(() => (addDays(today, 1) < next && today >= week ? addDays(today, 1) : today > next ? addDays(today, 1) : next));
  const nextWeek = today >= next ? startOfWeek(today, s.settings.weekStart) : next;
  return (
    <Sheet title={`مراجعة أسبوع ${fmtRange(days[0], days[6])}`} onClose={onClose} footer={(close) => <button className="btn wide" onClick={() => close(() => s.setPeriod(key, { reviewed: true }))}>خلصت المراجعة</button>}>
      <dl className="facts">
        <div><dt>المهام</dt><dd>{num(doneTasks)} من {num(tasks.length)}</dd></div>
        {!s.settings.hidden?.habits && <div><dt>العادات</dt><dd>{due.length ? `${num(Math.round((due.filter(Boolean).length / due.length) * 100))}٪` : '–'}</dd></div>}
        <div><dt>أحسن يوم</dt><dd>{best ? fmtFull(best.d).split(' ')[0] : '–'}</dd></div>
      </dl>
      {s.periods[key]?.focus && <Field label="كان تركيزك" group><p className="lead">{s.periods[key].focus}</p></Field>}
      {left.length > 0 && <Field label={`ضل من هالأسبوع: ${count(left.length, 'مهمة وحدة', 'مهمتين', 'مهام')}`} group><Leftovers items={left} tomorrow={start} week={nextWeek} weekLabel="الأسبوع الجاي" /></Field>}
      <Field label="شو زبط، وشو بدك تغيّر؟"><AutoText className="notes" value={s.periods[key]?.note ?? ''} placeholder="اكتب متل ما بتحكي مع حالك." onSave={(note) => s.setPeriod(key, { note: note || undefined })} /></Field>
      <Field label="تركيز الأسبوع الجاي"><AutoText className="notes" value={s.periods[nextKey]?.focus ?? ''} placeholder="شي واحد لو صار، الأسبوع بيكون ناجح." onSave={(focus) => s.setPeriod(nextKey, { focus })} /></Field>
    </Sheet>
  );
}
