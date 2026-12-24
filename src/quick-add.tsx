import { CalendarDays, Clock, Flag, Folder, Hourglass, Plus, Repeat2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { ISO, Item, Repeat } from './types';
import { DAYS_SHORT, fmtDay, fmtLength, fmtNear, fmtTime } from './lib/dates';
import { parseQuick } from './lib/parse';
import { toast, useStore, useUi } from './store';
import { Choice, MiniMonth, useToday } from './ui';

export const repeatText = (r: Repeat): string =>
  r.every === 'day' ? 'كل يوم'
  : r.every === 'month' ? 'كل شهر'
  : r.every === 'year' ? 'كل سنة'
  : r.days?.length ? `كل ${r.days.map((d) => DAYS_SHORT[d]).join(' و')}` : 'كل أسبوع';

type Defaults = Partial<Pick<Item, 'date' | 'week' | 'time' | 'projectId' | 'goalId' | 'star' | 'countdown'>>;

/** One line that understands dates, times and repeats. Used everywhere something is added. */
export function QuickAdd({ defaults = {}, placeholder = 'ضيف مهمة…', autoFocus, onAdded, full }: {
  defaults?: Defaults; placeholder?: string; autoFocus?: boolean; onAdded?: (stay: boolean) => void; full?: boolean;
}) {
  const today = useToday();
  const projects = useStore((s) => s.projects);
  const weekStart = useStore((s) => s.settings.weekStart);
  const add = useStore((s) => s.add);
  const [text, setText] = useState('');
  const [kind, setKind] = useState<Item['kind'] | null>(null);
  const [askDay, setAskDay] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const p = useMemo(() => parseQuick(text, today, weekStart, projects), [text, today, weekStart, projects]);
  const finalKind = kind ?? (defaults.countdown || (defaults.time && !text) ? 'event' : p.kind);
  const project = projects.find((x) => x.id === (p.projectId ?? defaults.projectId));
  const when = p.date || p.week ? { date: p.date, week: p.week } : { date: defaults.date, week: defaults.week };
  const time = p.time ?? defaults.time;

  const submit = (stay: boolean, day?: ISO) => {
    if (!p.title) { input.current?.focus(); return; }
    const row = { ...defaults, ...p, ...when, ...(day ? { date: day, week: undefined } : {}), time, kind: finalKind };
    // Nothing to count to without a day.
    if (row.countdown && !row.date) { setAskDay(true); return; }
    // An event has to be on a day; "this week" is only for tasks.
    if (row.kind === 'event' && !row.date) { row.date = today; row.week = undefined; }
    add('items', row);
    if (full || when.date !== defaults.date || when.week !== defaults.week) {
      toast(row.date ? `انضافت: ${fmtNear(row.date, today)}${time ? `، ${fmtTime(time)}` : ''}` : row.week ? 'انضافت لمهام الأسبوع' : 'انضافت للوارد');
    }
    setText('');
    setKind(null);
    setAskDay(false);
    onAdded?.(stay);
    if (stay) input.current?.focus();
  };
  const found = text.trim() !== '' && (p.date || p.week || p.time || p.repeat || p.star || p.projectId || p.minutes);

  return (
    <form className={`quick ${full ? 'full' : ''}`} onSubmit={(e: FormEvent) => { e.preventDefault(); submit(!full); }}>
      <div className="quick-line">
        <Plus aria-hidden />
        <input
          ref={input} value={text} placeholder={placeholder} aria-label={placeholder} autoFocus={autoFocus} enterKeyHint="done" autoComplete="off" maxLength={300}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && e.shiftKey) { e.preventDefault(); submit(true); } }}
        />
        {!full && text.trim() && <button className="btn small" type="submit">ضيف</button>}
      </div>
      {(full || found) && (
        <div className="quick-found" aria-live="polite">
          {full && <Choice label="النوع" value={finalKind} onChange={setKind} options={[['task', 'مهمة'], ['event', 'موعد']]} />}
          {(when.date || when.week) && <span><CalendarDays />{when.date ? fmtNear(when.date, today) : `أسبوع ${fmtDay(when.week!)}`}</span>}
          {time && <span><Clock />{fmtTime(time)}</span>}
          {p.minutes && <span><Hourglass />{fmtLength(p.minutes)}</span>}
          {p.repeat && <span><Repeat2 />{repeatText(p.repeat)}</span>}
          {project && <span><Folder />{project.title}</span>}
          {p.star && <span><Flag />مهمة</span>}
        </div>
      )}
      {askDay && !p.date && <div className="quick-day"><p>إيمتى بيوصل؟</p><MiniMonth onPick={(d) => submit(true, d)} /></div>}
      {full && (
        <div className="quick-foot">
          <p className="muted">اكتبها متل ما بتحكيها: «اجتماع الفريق كل أحد الساعة ١٠ الصبح»</p>
          <button type="button" className="btn quiet" disabled={!p.title} onClick={() => submit(true)}>ضيف وكمّل</button>
          <button type="submit" className="btn" disabled={!p.title}>ضيف</button>
        </div>
      )}
    </form>
  );
}

/** The add box, over any screen. Opened from the keyboard, so it appears at once. */
export function Capture() {
  const preset = useUi((s) => s.capture);
  const ref = useRef<HTMLDialogElement>(null);
  const close = () => useUi.setState({ capture: null });
  useEffect(() => { if (preset && !ref.current?.open) ref.current?.showModal(); }, [preset]);
  if (!preset) return null;
  return (
    <dialog ref={ref} className="palette" aria-label="ضيف شي جديد" onCancel={close} onPointerDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <QuickAdd full autoFocus defaults={preset} placeholder={preset.time ? 'شو الموعد؟' : 'شو بدك تضيف؟'} onAdded={(stay) => { if (!stay) close(); }} />
    </dialog>
  );
}
