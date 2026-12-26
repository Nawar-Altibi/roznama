import { Check, ChevronDown, ChevronLeft, ChevronRight, Flag, Plus, Repeat2, Sunrise, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type HTMLAttributes, type PointerEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { Link } from 'react-router-dom';
import type { Area, ISO, Item, Period, Step } from './types';
import { addDays, addMonths, DAYS_SHORT, dayOf, fmtDay, fmtNear, fmtRange, fmtTime, MONTHS, monthGrid, monthOf, num, startOfWeek, todayISO, weekday, yearOf } from './lib/dates';
import { areaOf, isDone, type Rank, ranked, rankOf, RANKS, stepDone, toggleStep } from './lib/plan';
import { useSaid } from './sections';
import { type Grip, Handle, Sorted, Sorter, useGrip } from './sort';
import { Thumb } from './views/photos';
import { deleteItem, linger, openSheet, undoable, useStore, useUi } from './store';

/** Today's date, refreshed when midnight passes or the app is opened again. */
export function useToday(): ISO {
  const [today, set] = useState(todayISO);
  useEffect(() => {
    const check = () => set(todayISO());
    const t = setInterval(check, 30_000);
    document.addEventListener('visibilitychange', check);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', check); };
  }, []);
  return today;
}

/** The time, looked at again every 20 seconds and when the app is opened again. */
export function useNow(): Date {
  const [now, set] = useState(() => new Date());
  useEffect(() => {
    const check = () => set(new Date());
    const t = setInterval(check, 20_000);
    document.addEventListener('visibilitychange', check);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', check); };
  }, []);
  return now;
}

export function useMedia(query: string): boolean {
  const [on, set] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const f = () => set(m.matches);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, [query]);
  return on;
}
export const WIDE = '(min-width: 1000px)';

/** An item's colour: its area's, or its calendar's at Google. */
export function useColor(item: Item): string {
  const area = useArea(item);
  return area ? areaColor(area) : item.source?.color ?? areaColor();
}

export const areaColor = (a?: Area): string => (a ? `var(--a${a.color % 6})` : 'var(--soft)');
export function useArea(x: { areaId?: string; projectId?: string; goalId?: string }): Area | undefined {
  return useStore((s) => {
    const id = areaOf(s, x);
    return s.areas.find((a) => a.id === id);
  });
}

/* ---------- layout pieces ---------- */

/** The petrol bar a screen hangs from. On a desktop it lies on the tiled wall behind the page, which grows and shrinks to fit it. */
export function Top({ className = '', children }: { className?: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const wide = useMedia(WIDE);
  useLayoutEffect(() => {
    const el = ref.current!;
    const wall = el.closest('.page')?.querySelector<HTMLElement>('.qashani');
    if (!wide || !wall) return;
    const fit = () => { wall.style.height = `${el.offsetHeight}px`; };
    fit();
    const o = new ResizeObserver(fit);
    o.observe(el);
    return () => o.disconnect();
  }, [wide]);
  return <header ref={ref} className={`top fillet ${className}`}>{children}</header>;
}

/** The screen's heading, its buttons, and the line under them. */
export function Head({ title, sub, foot, back, children }: { title: ReactNode; sub?: ReactNode; foot?: ReactNode; back?: string; children?: ReactNode }) {
  const wide = useMedia(WIDE);
  const said = useSaid(title);
  return (
    <Top>
      <div className="top-line" data-said={(said && !back) || undefined}>
        {back && !wide && <Link className="icon-btn" to={back} aria-label="رجوع"><ChevronRight /></Link>}
        <div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>
        {children}
      </div>
      {foot}
    </Top>
  );
}

/** Back and forward in time. In Arabic the past sits on the right. */
export function Pager({ onMove, onNow, nowLabel, isNow, what }: { onMove: (n: 1 | -1) => void; onNow: () => void; nowLabel: string; isNow: boolean; what: string }) {
  return (
    <div className="pager">
      <button className="icon-btn" onClick={() => onMove(-1)} aria-label={`${what} السابق`}><ChevronRight /></button>
      <button className="btn quiet" onClick={onNow} disabled={isNow}>{nowLabel}</button>
      <button className="icon-btn" onClick={() => onMove(1)} aria-label={`${what} الجاي`}><ChevronLeft /></button>
    </div>
  );
}

/* ---------- under the finger ---------- */

const EASE = 'cubic-bezier(0.23, 1, 0.32, 1)';
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** A small knock where the phone has one. */
export const knock = () => { navigator.vibrate?.(8); };

/** Follows one finger along one axis. `can` says which ways are open once the finger has shown where it is going. */
function useDrag(on: { can: (axis: 'x' | 'y', way: 1 | -1) => boolean; move: (axis: 'x' | 'y', d: number) => void; end: (axis: 'x' | 'y', d: number, speed: number) => void }) {
  const g = useRef<{ x: number; y: number; d: number; at: number; v: number; axis?: 'x' | 'y' } | null>(null);
  const dragged = useRef(false);
  const stop = (go: boolean) => {
    const s = g.current;
    g.current = null;
    if (s?.axis) on.end(s.axis, go ? s.d : 0, go ? s.v : 0);
  };
  return {
    onPointerDown: (e: PointerEvent) => {
      dragged.current = false;
      if (e.isPrimary && !e.button) g.current = { x: e.clientX, y: e.clientY, d: 0, at: e.timeStamp, v: 0 };
    },
    onPointerMove: (e: PointerEvent) => {
      const s = g.current;
      if (!s || !e.isPrimary) return;
      const dx = e.clientX - s.x;
      const dy = e.clientY - s.y;
      if (!s.axis) {
        if (Math.hypot(dx, dy) < 9) return;
        const axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
        if (!on.can(axis, (axis === 'x' ? dx : dy) > 0 ? 1 : -1)) { g.current = null; return; }
        s.axis = axis;
        dragged.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
      }
      const d = s.axis === 'x' ? dx : dy;
      s.v = 0.5 * s.v + (0.5 * (d - s.d)) / Math.max(1, e.timeStamp - s.at);
      s.d = d;
      s.at = e.timeStamp;
      on.move(s.axis, d);
    },
    onPointerUp: () => stop(true),
    onPointerCancel: () => stop(false),
    // Letting go of a drag is not a tap.
    onClickCapture: (e: { preventDefault: () => void; stopPropagation: () => void }) => { if (dragged.current) { e.preventDefault(); e.stopPropagation(); dragged.current = false; } },
  };
}

/** Pulled sideways it moves in time. What is next waits on the left in Arabic, so the finger goes right for it.
    With onPull it can also be pulled down: `--pull` goes from 0 to 1 on the way. */
export function Flick({ onMove, onPull, children, className = '', ...rest }: { onMove: (n: 1 | -1) => void; onPull?: () => void; children: ReactNode } & Omit<HTMLAttributes<HTMLDivElement>, 'onPointerDown'>) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useDrag({
    can: (axis, way) => axis === 'x' || (!!onPull && way === 1),
    move: (axis, d) => {
      const el = ref.current!;
      if (axis === 'x') el.style.transform = `translateX(${d}px)`;
      else el.style.setProperty('--pull', String(Math.min(1, Math.max(0, d / 110))));
    },
    end: (axis, d, v) => {
      const el = ref.current!;
      if (axis === 'y') {
        const far = d > 78 || (d > 24 && v > 0.5);
        el.style.removeProperty('--pull');
        if (far) { knock(); onPull?.(); }
        return;
      }
      const way = Math.sign(d) as 1 | -1;
      const go = Math.abs(d) > Math.min(90, el.offsetWidth * 0.24) || (Math.abs(d) > 20 && v * way > 0.35);
      el.style.transform = '';
      const at = `translateX(${d}px)`;
      if (!go) { if (d) el.animate([{ transform: at }, { transform: 'none' }], { duration: still() ? 0 : 260, easing: EASE }); return; }
      const turn = () => {
        flushSync(() => onMove(way));
        el.animate([{ transform: `translateX(${-way * 56}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: still() ? 0 : 280, easing: EASE });
      };
      if (still()) turn();
      else el.animate([{ transform: at, opacity: 1 }, { transform: `translateX(${d + way * 40}px)`, opacity: 0 }], { duration: 90, easing: 'ease-in' }).onfinish = turn;
    },
  });
  return <div ref={ref} className={`flick ${onPull ? 'pulls' : ''} ${className}`} {...rest} {...drag}>{children}</div>;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="empty"><strong>{title}</strong>{children && <p>{children}</p>}</div>;
}

export function Choice<T extends string | number>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="choice" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>
      ))}
    </div>
  );
}

export function Field({ label, children, group }: { label: string; children: ReactNode; group?: boolean }) {
  const Tag = group ? 'div' : 'label';
  return <Tag className="field" {...(group ? { role: 'group', 'aria-label': label } : {})}><span>{label}</span>{children}</Tag>;
}

/** A progress bar with a tick where the calendar says you should be. */
export function Progress({ ratio, pace, color, label }: { ratio: number; pace?: number; color?: string; label: string }) {
  return (
    <div className="bar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(ratio * 100)} style={{ '--c': color } as CSSProperties}>
      <i style={{ transform: `scaleX(${ratio})` }} />
      {pace !== undefined && pace > 0 && pace < 1 && ratio < 1 && <b style={{ insetInlineStart: `${pace * 100}%` }} title={`المفروض توصل لهون اليوم: ${num(Math.round(pace * 100))}٪`} />}
    </div>
  );
}

/* ---------- text that saves itself ---------- */

export function AutoText({ value, onSave, required, className, ...rest }: {
  value: string; onSave: (v: string) => void; required?: boolean; className?: string; placeholder?: string; 'aria-label'?: string; autoFocus?: boolean; maxLength?: number;
}) {
  const [text, setText] = useState(value);
  const ref = useRef<HTMLTextAreaElement>(null);
  const latest = useRef({ text, value, onSave });
  latest.current = { text, value, onSave };
  // A new value from elsewhere shows, unless something is being typed here.
  const shown = useRef(value);
  useEffect(() => {
    if (latest.current.text === shown.current || document.activeElement !== ref.current) setText(value);
    shown.current = value;
  }, [value]);
  const save = () => {
    const { text: t, value: v, onSave: f } = latest.current;
    const clean = t.trim();
    if (required && !clean) setText(v);
    else if (clean !== v) f(clean);
  };
  // Closing the sheet unmounts the field before it blurs, so save then too.
  useEffect(() => () => {
    const { text: t, value: v, onSave: f } = latest.current;
    const clean = t.trim();
    if (clean !== v && (clean || !required)) f(clean);
  }, [required]);
  return (
    <textarea
      ref={ref} rows={1} className={`auto ${className ?? ''}`} value={text} {...rest}
      onChange={(e) => setText(e.target.value)} onBlur={save}
      onKeyDown={(e) => { if (e.key === 'Enter' && (required || e.ctrlKey)) { e.preventDefault(); e.currentTarget.blur(); } }}
    />
  );
}

/** Focus line for a week, a month or a year. */
export function Focus({ id, placeholder, label }: { id: string; placeholder: string; label: string }) {
  const focus = useStore((s) => (s.periods[id] as Period | undefined)?.focus ?? '');
  const save = useStore((s) => s.setPeriod);
  return <AutoText key={id} className="focus" value={focus} placeholder={placeholder} aria-label={label} maxLength={140} onSave={(v) => save(id, { focus: v })} />;
}

/* ---------- task row ---------- */

/** What is finished by hand gets a small star; what was finished before does not get one again. */
export function usePop(): [string, (finished: boolean) => void, () => void] {
  const [pop, set] = useState(false);
  return [pop ? 'pop' : '', set, () => set(false)];
}

export function Tick({ on, onToggle, label, color }: { on: boolean; onToggle: () => void; label: string; color?: string }) {
  const [pop, burst, burstEnd] = usePop();
  return (
    <button className={`tick ${pop}`} role="checkbox" aria-checked={on} aria-label={label} onClick={() => { burst(!on); onToggle(); }} onAnimationEnd={burstEnd} style={{ '--c': color } as CSSProperties}>
      <svg viewBox="0 0 24 24" aria-hidden><path d="M6 12.5l4 4 8-9" pathLength={1} /></svg>
    </button>
  );
}

/** The same items, with what was ticked a moment ago still in its place. Row shows the tick. */
export function useHeld(items: Item[]): Item[] {
  const fresh = useUi((s) => s.fresh);
  return useMemo(() => (!fresh.length ? items : items.map((i) => {
    const f = fresh.find((x) => x.id === i.id);
    return f ? { ...i, doneOn: undefined, doneDays: i.doneDays?.filter((d) => d !== f.on) } : i;
  })), [items, fresh]);
}

/** The four priorities, in one line. The highest is «أهم شي»: it leads its day. */
export const RankPick = ({ item, onChange }: { item: Pick<Item, 'star' | 'priority'>; onChange: (change: Pick<Item, 'star' | 'priority'>) => void }) => (
  <Choice label="الأولوية" value={rankOf(item)} onChange={(r) => onChange(ranked(r))} options={([4, 3, 2, 1] as Rank[]).map((r) => [r, RANKS[r]])} />
);
export const RankFlag = ({ rank }: { rank: Rank }) => (rank < 4 ? <Flag className="rank" data-rank={rank} aria-label={`أولوية ${RANKS[rank]}`} role="img" /> : null);

export function Row({ item, on, showDate, as: Tag = 'li', grip, children }: { item: Item; on: ISO; showDate?: boolean; as?: 'li' | 'div'; grip?: Grip; children?: ReactNode }) {
  const toggle = useStore((s) => s.toggleItem);
  const project = useStore((s) => s.projects.find((p) => p.id === item.projectId));
  const area = useArea(item);
  const color = useColor(item);
  const today = useToday();
  const wide = useMedia(WIDE);
  const fresh = useUi((s) => s.fresh.some((f) => f.id === item.id));
  const done = fresh || isDone(item, on);
  const flip = () => { if (!done) { knock(); linger(item.id, on); } toggle(item.id, on); };
  const cls = `row ${done ? 'is-done' : ''} ${item.star ? 'is-star' : ''} ${item.steps?.length ? 'has-steps' : ''} ${fresh ? 'is-fresh' : ''}`;
  const inside = (
    <>
      {wide && grip && <Handle grip={grip} label={item.title} />}
      {item.kind === 'task'
        ? <Tick on={done} onToggle={flip} label={`خلّصت: ${item.title}`} color={area && areaColor(area)} />
        : <i className="event-mark" style={{ background: color }} />}
      <button className="row-body" onClick={() => openSheet({ type: 'item', id: item.id, on })}>
        <span className="row-title">{item.title}</span>
        <span className="row-meta">
          {item.time && <span className="at">{fmtTime(item.time)}</span>}
          {item.until && <span>{fmtRange(item.date!, item.until)}</span>}
          {showDate && item.date && !item.until && <span className={item.date < today && !done ? 'late' : ''}>{fmtNear(item.date, today)}</span>}
          {showDate && !item.date && item.week && <span>أسبوع {fmtDay(item.week)}</span>}
          {(project || area) && <span className="tag" style={{ '--c': areaColor(area) } as CSSProperties}>{project?.title ?? area?.name}</span>}
          {!project && !area && item.source?.calendar && <span className="tag" style={{ '--c': color } as CSSProperties}>{item.source.calendar}</span>}
          {item.repeat && <Repeat2 aria-label="بتتكرر" />}
        </span>
      </button>
      {!!item.photos?.length && <Thumb photos={item.photos} />}
      {!done && <RankFlag rank={rankOf(item)} />}
      {children}
      {!item.google && <button className="icon-btn row-del" aria-label={`احذف: ${item.title}`} onClick={() => deleteItem(item, on)}><Trash2 /></button>}
      {!!item.steps?.length && <RowSteps item={item} on={on} />}
    </>
  );
  const move = grip && { ref: grip.ref as never, style: grip.style, ...grip.on };
  if (wide || Tag === 'div' || item.google) return <Tag className={`${cls} ${grip?.className ?? ''}`} {...move}>{inside}</Tag>;
  return <Slide item={item} on={on} later={item.kind === 'task' && !item.repeat && !done} className={cls} grip={grip}>{inside}</Slide>;
}

/** A row on a phone slides under the finger: right throws it away, left leaves it for tomorrow. Both can be taken back. */
function Slide({ item, on, later, className, grip, children }: { item: Item; on: ISO; later: boolean; className: string; grip?: Grip; children: ReactNode }) {
  const li = useRef<HTMLLIElement>(null);
  const front = useRef<HTMLDivElement>(null);
  const today = useToday();
  const place = grip?.ref;
  const set = useCallback((el: HTMLLIElement | null) => { li.current = el; place?.(el); }, [place]);
  const FAR = 104;
  const ready = useRef(false);
  const drag = useDrag({
    // A row held long enough to be picked up is on its way to another place.
    can: (axis, way) => axis === 'x' && (way === 1 || later) && !document.querySelector('.dragging'),
    move: (_, d) => {
      // Past the mark, or the way that has nothing in it, it pulls back.
      const x = d < 0 && !later ? d * 0.15 : Math.abs(d) > FAR ? Math.sign(d) * (FAR + (Math.abs(d) - FAR) * 0.45) : d;
      front.current!.style.transform = `translateX(${x}px)`;
      li.current!.dataset.way = d > 0 ? 'del' : 'later';
      const now = Math.abs(d) > FAR && (d > 0 || later);
      if (now !== ready.current) { ready.current = now; li.current!.toggleAttribute('data-ready', now); if (now) knock(); }
    },
    end: (_, d, v) => {
      const el = front.current!;
      const from = el.style.transform || 'none';
      const go = ready.current || (Math.abs(d) > 40 && v * Math.sign(d) > 0.6 && (d > 0 || later));
      ready.current = false;
      el.style.transform = '';
      const act = () => (d > 0 ? deleteItem(item, on) : undoable('انتقلت لبكرا', () => useStore.getState().patch('items', item.id, { date: addDays(on > today ? on : today, 1), week: undefined })));
      const back = () => { el.animate([{ transform: from }, { transform: 'none' }], { duration: still() ? 0 : 280, easing: EASE }); li.current?.removeAttribute('data-ready'); };
      if (!go || (d > 0 && item.repeat)) { back(); if (go) act(); return; }
      if (still()) { act(); return; }
      // Out it goes, and the rows under it close the gap at the same time.
      const h = li.current!.offsetHeight;
      el.animate([{ transform: from }, { transform: `translateX(${Math.sign(d) * 110}%)` }], { duration: 220, easing: EASE, fill: 'forwards' });
      li.current!.animate([{ height: `${h}px` }, { height: '0px' }], { duration: 220, delay: 60, easing: EASE, fill: 'forwards' }).onfinish = act;
    },
  });
  return (
    <li ref={set} className={`slide-row ${grip?.className ?? ''}`} style={grip?.style} {...drag} {...grip?.on}>
      <span className="slide-del" aria-hidden><Trash2 />احذف</span>
      <span className="slide-later" aria-hidden><Sunrise />بكرا</span>
      <div ref={front} className={className}>{children}</div>
    </li>
  );
}

/** «٢ من ٥» under a task; opens in place to tick. */
function RowSteps({ item, on }: { item: Item; on: ISO }) {
  const patch = useStore((s) => s.patch);
  const area = useArea(item);
  const steps = item.steps!;
  const done = steps.filter((s) => stepDone(item, s, on)).length;
  return (
    <details className="row-steps">
      <summary aria-label={`المهام الفرعية: خلص ${num(done)} من ${num(steps.length)}`}><i style={{ '--p': done / steps.length } as CSSProperties} />{num(done)} من {num(steps.length)}<ChevronDown aria-hidden /></summary>
      <ul>{steps.map((s) => {
        const ticked = stepDone(item, s, on);
        return (
          <li key={s.id} className={ticked ? 'is-done' : ''}>
            <Tick on={ticked} label={s.title} color={area && areaColor(area)} onToggle={() => patch('items', item.id, { steps: toggleStep(item, s.id, on) })} />
            <span className="row-title">{s.title}</span>
          </li>
        );
      })}</ul>
    </details>
  );
}

/** Its words are being edited in place, so it moves by its grip only. */
function StepRow({ step, done, alone, children }: { step: Step; done: boolean; alone: boolean; children: ReactNode }) {
  const grip = useGrip(step.id);
  return <li ref={grip.ref} style={grip.style} className={`row ${done ? 'is-done' : ''} ${grip.className}`}>{!alone && <Handle grip={grip} label={step.title} />}{children}</li>;
}

/** A checklist to write, tick and put in order: inside a goal or a task, or a side of life. */
export function StepList({ steps, isOn, onToggle, onChange, color, label, placeholder = `${label} جديدة…`, actions, bare }: {
  steps: Step[]; isOn: (s: Step) => boolean; onToggle: (id: string) => void; onChange: (steps: Step[]) => void; color?: string; label: string; placeholder?: string; actions?: (s: Step) => ReactNode;
  /** Without the line that adds to it. */
  bare?: boolean;
}) {
  const [text, setText] = useState('');
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    onChange([...steps, { id: crypto.randomUUID(), title: text.trim(), done: false }]);
    setText('');
  };
  const by = new Map(steps.map((s) => [s.id, s]));
  return (
    <div className="steps">
      {steps.length > 0 && (
        <Sorter lists={{ steps: steps.map((s) => s.id) }} onDrop={(_, __, ids) => onChange(ids.flatMap((id) => by.get(id) ?? []))}>
          <ul><Sorted list="steps">{(id) => {
            const s = by.get(id);
            return s && (
              <StepRow key={id} step={s} done={isOn(s)} alone={steps.length < 2}>
                <Tick on={isOn(s)} label={s.title} color={color} onToggle={() => onToggle(s.id)} />
                <AutoText className="row-title" value={s.title} required aria-label={label} onSave={(title) => onChange(steps.map((x) => (x.id === s.id ? { ...x, title } : x)))} />
                {actions?.(s)}
                <button className="icon-btn" aria-label={`شيل: ${s.title}`} onClick={() => onChange(steps.filter((x) => x.id !== s.id))}><X /></button>
              </StepRow>
            );
          }}</Sorted></ul>
        </Sorter>
      )}
      {!bare && <form className="quick" onSubmit={add}>
        <div className="quick-line">
          <Plus aria-hidden /><input value={text} maxLength={300} onChange={(e) => setText(e.target.value)} placeholder={placeholder} aria-label={`${label} جديدة`} />
          {text.trim() && <button className="btn small">ضيف</button>}
        </div>
      </form>}
    </div>
  );
}

/* ---------- dates ---------- */

export function MiniMonth({ value, onPick }: { value?: ISO; onPick: (d: ISO) => void }) {
  const today = useToday();
  const weekStart = useStore((s) => s.settings.weekStart);
  const [view, setView] = useState(value ?? today);
  const [y, m] = [yearOf(view), monthOf(view)];
  return (
    <div className="mini">
      <div className="mini-head">
        <button type="button" className="icon-btn" aria-label="الشهر السابق" onClick={() => setView(addMonths(view, -1))}><ChevronRight /></button>
        <strong>{MONTHS[m]} {num(y)}</strong>
        <button type="button" className="icon-btn" aria-label="الشهر الجاي" onClick={() => setView(addMonths(view, 1))}><ChevronLeft /></button>
      </div>
      <div className="mini-grid">
        {Array.from({ length: 7 }, (_, i) => <span key={i} className="muted">{DAYS_SHORT[(weekStart + i) % 7].slice(0, 2)}</span>)}
        {monthGrid(y, m, weekStart).map((d) => (
          <button
            type="button" key={d} aria-label={fmtDay(d, true)} aria-pressed={d === value}
            className={`${monthOf(d) !== m ? 'out' : ''} ${d === today ? 'now' : ''}`} onClick={() => onPick(d)}
          >{num(dayOf(d))}</button>
        ))}
      </div>
    </div>
  );
}

export function WhenPick({ date, week, onChange }: { date?: ISO; week?: ISO; onChange: (v: { date?: ISO; week?: ISO }) => void }) {
  const today = useToday();
  const weekStart = useStore((s) => s.settings.weekStart);
  const [open, setOpen] = useState(false);
  const thisWeek = startOfWeek(today, weekStart);
  const quick: [string, { date?: ISO; week?: ISO }][] = [
    ['اليوم', { date: today }],
    ['بكرا', { date: addDays(today, 1) }],
    ['هالأسبوع', { week: thisWeek }],
    ['الأسبوع الجاي', { week: addDays(thisWeek, 7) }],
    ['بلا موعد', {}],
  ];
  const isOn = (v: { date?: ISO; week?: ISO }) => v.date === date && v.week === week;
  const custom = !quick.some(([, v]) => isOn(v));
  return (
    <div>
      <div className="chips">
        {quick.map(([text, v]) => (
          <button type="button" className="chip" key={text} aria-pressed={isOn(v)} onClick={() => { onChange({ date: undefined, week: undefined, ...v }); setOpen(false); }}>{text}</button>
        ))}
        <button type="button" className="chip" aria-pressed={custom} aria-expanded={open} onClick={() => setOpen(!open)}>
          {custom && date ? `${DAYS_SHORT[weekday(date)]} ${fmtDay(date)}` : custom && week ? `أسبوع ${fmtDay(week)}` : 'يوم تاني'}
        </button>
      </div>
      {open && <MiniMonth value={date} onPick={(d) => { onChange({ date: d, week: undefined }); setOpen(false); }} />}
    </div>
  );
}

export function DayToggles({ value, onChange }: { value: number[]; onChange: (d: number[]) => void }) {
  const weekStart = useStore((s) => s.settings.weekStart);
  return (
    <div className="chips tight">
      {Array.from({ length: 7 }, (_, i) => (weekStart + i) % 7).map((d) => (
        <button
          type="button" key={d} className="chip" aria-pressed={value.includes(d)}
          onClick={() => onChange(value.includes(d) ? value.filter((x) => x !== d) : [...value, d].sort())}
        >{DAYS_SHORT[d]}</button>
      ))}
    </div>
  );
}

export function AreaPick({ value, onChange }: { value?: string; onChange: (id?: string) => void }) {
  const areas = useStore((s) => s.areas);
  return (
    <div className="chips">
      {areas.map((a) => (
        <button
          type="button" key={a.id} className="chip dot" aria-pressed={a.id === value} style={{ '--c': areaColor(a) } as CSSProperties}
          onClick={() => onChange(a.id === value ? undefined : a.id)}
        >{a.name}</button>
      ))}
    </div>
  );
}

/* ---------- sheet: a side panel on desktop, a bottom sheet on a phone ---------- */

export function Sheet({ title, onClose, children, footer, kind = 'side' }: {
  title: string; onClose: () => void; children: ReactNode; footer?: (close: (then?: () => void) => void) => ReactNode; kind?: 'side' | 'center';
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const closing = useRef(false);
  const close = (then?: () => void) => {
    if (closing.current) return;
    closing.current = true;
    if (ref.current) { ref.current.style.transform = ''; ref.current.dataset.closing = ''; }
    setTimeout(() => { onClose(); then?.(); }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 220);
  };
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    // Start on the heading: no stray ring on the close button, no keyboard popping up on a phone.
    d.querySelector('h2')?.focus();
    return () => d.close();
  }, []);

  /* Drag the header down to dismiss. While the finger is down the sheet is the finger. */
  const drag = useRef<{ y: number; t: number; dy: number } | null>(null);
  const phone = () => !matchMedia(WIDE).matches;
  return (
    <dialog
      ref={ref} className={`sheet ${kind}`} aria-label={title}
      onCancel={(e) => { e.preventDefault(); close(); }}
      onPointerDown={(e) => { if (e.target === e.currentTarget) close(); }}
    >
      <div className="sheet-in">
        <header
          onPointerDown={(e) => {
            if (!phone() || (e.target as Element).closest('button')) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { y: e.clientY, t: e.timeStamp, dy: 0 };
            ref.current!.style.transition = 'none';
          }}
          onPointerMove={(e) => {
            if (!drag.current) return;
            const dy = e.clientY - drag.current.y;
            drag.current.dy = dy;
            ref.current!.style.transform = `translateY(${dy > 0 ? dy : dy * 0.15}px)`;
          }}
          onPointerUp={(e) => {
            const g = drag.current;
            if (!g) return;
            drag.current = null;
            ref.current!.style.transition = '';
            const speed = g.dy / Math.max(1, e.timeStamp - g.t);
            if (g.dy > 140 || (g.dy > 24 && speed > 0.5)) close();
            else ref.current!.style.transform = '';
          }}
          onPointerCancel={() => { drag.current = null; ref.current!.style.transition = ''; ref.current!.style.transform = ''; }}
        >
          <h2 tabIndex={-1}>{title}</h2>
          <button className="icon-btn" onClick={() => close()} aria-label="سكّر"><X /></button>
        </header>
        <div className="sheet-body">{children}</div>
        {footer && <footer>{footer(close)}</footer>}
      </div>
    </dialog>
  );
}

export function Toast() {
  const t = useUi((s) => s.toast);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!t) return;
    ref.current?.showPopover?.();
    const id = setTimeout(() => useUi.setState({ toast: null }), t.undo ? 7000 : 3500);
    return () => clearTimeout(id);
  }, [t]);
  return (
    <div role="status" aria-live="polite">
      {t && (
        <div className="toast" key={t.id} ref={ref} popover="manual">
          <Check aria-hidden /><span>{t.text}</span>
          {t.undo && <button onClick={() => { t.undo!(); useUi.setState({ toast: null }); }}>تراجع</button>}
        </div>
      )}
    </div>
  );
}
