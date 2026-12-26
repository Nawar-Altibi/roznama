import { ArrowUp, CalendarDays, Clock, Flag, Folder, Hourglass, Plus, Repeat2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent, type RefObject } from 'react';
import type { ISO, Item, Repeat } from './types';
import { addDays, DAYS_SHORT, fmtDay, fmtLength, fmtNear, fmtTime, startOfWeek } from './lib/dates';
import { parseQuick } from './lib/parse';
import { type Rank, ranked, rankOf, RANKS } from './lib/plan';
import { write as writeNote } from './notes';
import { toast, useStore, useUi, type Draft } from './store';
import { Choice, MiniMonth, useMedia, useToday, WIDE } from './ui';

export const repeatText = (r: Repeat): string =>
  r.every === 'day' ? 'كل يوم'
  : r.every === 'month' ? 'كل شهر'
  : r.every === 'year' ? 'كل سنة'
  : r.days?.length ? `كل ${r.days.map((d) => DAYS_SHORT[d]).join(' و')}` : 'كل أسبوع';

type When = { date?: ISO; week?: ISO };
/** What was tapped instead of written. */
interface Taps { kind?: Item['kind'] | 'note'; when?: When; time?: string; rank?: Rank }

/** The line being written: what it says, over what it was opened with, under what was tapped. */
function useDraft(defaults: Draft, { tell, onAdded }: { tell?: boolean; onAdded?: (stay: boolean) => void }) {
  const today = useToday();
  const projects = useStore((s) => s.projects);
  const weekStart = useStore((s) => s.settings.weekStart);
  const add = useStore((s) => s.add);
  const [text, write] = useState('');
  const [taps, setTaps] = useState<Taps>({});
  const [askDay, setAskDay] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const read = (t: string) => parseQuick(t, today, weekStart, projects);
  const p = useMemo(() => read(text), [text, today, weekStart, projects]); // eslint-disable-line react-hooks/exhaustive-deps
  const kind = taps.kind ?? (defaults.countdown || (defaults.time && !text) ? 'event' : p.kind);
  const project = projects.find((x) => x.id === (p.projectId ?? defaults.projectId));
  const when: When = taps.when ?? (p.date || p.week ? { date: p.date, week: p.week } : { date: defaults.date, week: defaults.week });
  const time = taps.time ?? p.time ?? defaults.time;
  const said = rankOf(p);
  const rank = taps.rank ?? (said < 4 ? said : rankOf(defaults));

  const setText = (t: string) => {
    write(t);
    // A day written after one was tapped is the newer answer.
    const n = read(t);
    if (taps.when && (n.date || n.week) && (n.date !== p.date || n.week !== p.week)) setTaps({ ...taps, when: undefined });
    if (taps.time && n.time && n.time !== p.time) setTaps((x) => ({ ...x, time: undefined }));
  };
  // A note is kept as it was written: a day in it is only words.
  const ready = kind === 'note' ? !!text.trim() : !!p.title;
  const submit = (stay: boolean, day?: ISO) => {
    if (!ready) { input.current?.focus(); return; }
    if (kind === 'note') {
      writeNote(crypto.randomUUID(), { text: text.trim() });
      toast('انحفظت بالملاحظات');
      write('');
      onAdded?.(stay);
      if (stay) input.current?.focus();
      return;
    }
    const row = { ...defaults, ...p, ...when, ...(day ? { date: day, week: undefined } : {}), time, ...ranked(rank), kind };
    // Nothing to count to without a day.
    if (row.countdown && !row.date) { setAskDay(true); return; }
    // An event has to be on a day; "this week" is only for tasks.
    if (row.kind === 'event' && !row.date) { row.date = today; row.week = undefined; }
    // Something with an hour and no day is for today.
    if (taps.time && !row.date) { row.date = today; row.week = undefined; }
    add('items', row);
    if (tell || when.date !== defaults.date || when.week !== defaults.week) {
      toast(row.date ? `انضافت: ${fmtNear(row.date, today)}${time ? `، ${fmtTime(time)}` : ''}` : row.week ? 'انضافت لمهام الأسبوع' : 'انضافت للوارد');
    }
    write('');
    // Several things for one day are often written in a row, so the day stays.
    setTaps({ when: taps.when });
    setAskDay(false);
    onAdded?.(stay);
    if (stay) input.current?.focus();
  };
  return { today, weekStart, text, setText, tap: (t: Taps) => setTaps({ ...taps, ...t }), p, kind, ready, project, when, time, rank, askDay, input, submit };
}

/** One line that understands dates, times and repeats. Used everywhere something is added. */
export function QuickAdd(props: { defaults?: Draft; placeholder?: string; autoFocus?: boolean; onAdded?: (stay: boolean) => void; full?: boolean }) {
  const wide = useMedia(WIDE);
  const { defaults = {}, placeholder = 'ضيف مهمة…', full } = props;
  // On a phone it is a door to the box above the keyboard, the same one the + opens.
  if (!wide && !full) return (
    <button type="button" className="quick-open" onClick={() => useUi.setState({ capture: { ...defaults, hint: placeholder } })}><Plus aria-hidden />{placeholder}</button>
  );
  return <QuickLine {...props} defaults={defaults} placeholder={placeholder} />;
}

function QuickLine({ defaults, placeholder, autoFocus, onAdded, full }: { defaults: Draft; placeholder: string; autoFocus?: boolean; onAdded?: (stay: boolean) => void; full?: boolean }) {
  const { today, text, setText, tap, p, kind, ready, project, when, time, rank, askDay, input, submit } = useDraft(defaults, { tell: full, onAdded });
  const note = kind === 'note';
  const found = text.trim() !== '' && (p.date || p.week || p.time || p.repeat || rankOf(p) < 4 || p.projectId || p.minutes);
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
          {full && <Choice label="النوع" value={kind} onChange={(k) => tap({ kind: k })} options={KINDS} />}
          {note ? <span>بتنحفظ متل ما هي بالملاحظات.</span> : <>
          {(when.date || when.week) && <span><CalendarDays />{when.date ? fmtNear(when.date, today) : `أسبوع ${fmtDay(when.week!)}`}</span>}
          {time && <span><Clock />{fmtTime(time)}</span>}
          {p.minutes && <span><Hourglass />{fmtLength(p.minutes)}</span>}
          {p.repeat && <span><Repeat2 />{repeatText(p.repeat)}</span>}
          {project && <span><Folder />{project.title}</span>}
          {full && kind === 'task' ? <RankChip rank={rank} onPick={(r) => tap({ rank: r })} /> : rankOf(p) < 4 && <span><Flag />أولوية {RANKS[rankOf(p)]}</span>}
          </>}
        </div>
      )}
      {askDay && !p.date && <div className="quick-day"><p>إيمتى بيوصل؟</p><MiniMonth onPick={(d) => submit(true, d)} /></div>}
      {full && (
        <div className="quick-foot">
          <p className="muted">اكتبها متل ما بتحكيها: «اجتماع الفريق كل أحد الساعة ١٠ الصبح»</p>
          <button type="button" className="btn quiet" disabled={!ready} onClick={() => submit(true)}>ضيف وكمّل</button>
          <button type="submit" className="btn" disabled={!ready}>ضيف</button>
        </div>
      )}
    </form>
  );
}

const KINDS: [Item['kind'] | 'note', string][] = [['task', 'مهمة'], ['event', 'موعد'], ['note', 'ملاحظة']];

/** The phone's own list opens over it, so the box and its words stay where they are. */
const RankChip = ({ rank, onPick }: { rank: Rank; onPick: (r: Rank) => void }) => (
  <label className="chip rank-chip" data-on={rank < 4 || undefined}>
    <Flag aria-hidden />{rank < 4 ? `أولوية ${RANKS[rank]}` : 'الأولوية'}
    <select value={rank} aria-label="الأولوية" onChange={(e) => onPick(Number(e.target.value) as Rank)}>
      {([1, 2, 3, 4] as Rank[]).map((r) => <option key={r} value={r}>{r === 4 ? 'بلا أولوية' : RANKS[r]}</option>)}
    </select>
  </label>
);

/** On a phone the box sits on the keyboard, with the usual answers one tap away. It stays open for the next thing. */
function Composer({ preset: { hint, ...defaults } }: { preset: Draft & { hint?: string } }) {
  const { today, weekStart, text, setText, tap, p, kind, ready, project, when, time, rank, askDay, input, submit } = useDraft(defaults, { tell: true });
  const note = kind === 'note';
  const [month, setMonth] = useState(false);
  const week = startOfWeek(today, weekStart);
  const days: [string, When][] = [['اليوم', { date: today }], ['بكرا', { date: addDays(today, 1) }], ['هالأسبوع', { week }]];
  const isOn = (w: When) => w.date === when.date && w.week === when.week;
  const other = (when.date || when.week) && !days.some(([, w]) => isOn(w));
  const read = p.repeat || p.minutes || project;
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); submit(true); }}>
      <div className="composer-line">
        <input
          ref={input} value={text} autoFocus enterKeyHint="send" autoComplete="off" maxLength={300}
          placeholder={hint ?? 'شو بدك تضيف؟'} aria-label={hint ?? 'شو بدك تضيف؟'} onChange={(e) => setText(e.target.value)}
        />
        <button type="submit" className="send" disabled={!ready} aria-label="ضيف"><ArrowUp /></button>
      </div>
      {note ? <p className="composer-read muted">بتنحفظ متل ما هي بالملاحظات.</p> : text.trim() && read ? (
        <p className="composer-read" aria-live="polite">
          {p.repeat && <span><Repeat2 />{repeatText(p.repeat)}</span>}
          {p.minutes && <span><Hourglass />{fmtLength(p.minutes)}</span>}
          {project && <span><Folder />{project.title}</span>}
        </p>
      ) : !text && <p className="composer-read muted">اكتبها متل ما بتحكيها: «قهوة مع سامر بكرا الساعة ٥»</p>}
      <div className="composer-chips">
        <Choice label="النوع" value={kind} onChange={(k) => tap(k === 'event' && !when.date ? { kind: k, when: { date: today } } : { kind: k })} options={hint ? KINDS.slice(0, 2) : KINDS} />
        {!note && <>
        {days.filter(([, w]) => kind === 'task' || w.date).map(([name, w]) => (
          <button key={name} type="button" className="chip" aria-pressed={isOn(w)} onClick={() => { tap({ when: isOn(w) ? {} : w }); setMonth(false); }}>{name}</button>
        ))}
        <button type="button" className="chip" aria-pressed={!!other} aria-expanded={month} onClick={() => setMonth(!month)}>
          <CalendarDays aria-hidden />{other ? (when.date ? fmtNear(when.date, today) : `أسبوع ${fmtDay(when.week!)}`) : 'يوم تاني'}
        </button>
        <label className="chip" data-on={!!time || undefined}>
          <Clock aria-hidden />{time ? fmtTime(time) : 'الساعة'}
          <input type="time" value={time ?? ''} aria-label="الساعة" onClick={(e) => e.currentTarget.showPicker?.()} onChange={(e) => tap({ time: e.target.value || undefined })} />
        </label>
        {kind === 'task' && <RankChip rank={rank} onPick={(r) => tap({ rank: r })} />}
        </>}
      </div>
      {!note && (month || (askDay && !p.date)) && (
        <div className="composer-month">{askDay && !p.date && <p>إيمتى بيوصل؟</p>}<MiniMonth value={when.date} onPick={(d) => { if (askDay) submit(true, d); else tap({ when: { date: d } }); setMonth(false); }} /></div>
      )}
    </form>
  );
}

/** Safari lays the keyboard over the page and says so here; other browsers shrink the page themselves, and this stays at zero. */
function useKeyboard(box: RefObject<HTMLElement | null>, on: boolean) {
  useEffect(() => {
    const v = window.visualViewport;
    if (!v || !on) return;
    const look = () => { if (v.scale === 1) box.current?.style.setProperty('--kb', `${Math.max(0, Math.round(innerHeight - v.height - v.offsetTop))}px`); };
    look();
    v.addEventListener('resize', look);
    v.addEventListener('scroll', look);
    return () => { v.removeEventListener('resize', look); v.removeEventListener('scroll', look); };
  }, [box, on]);
}

/** The add box, over any screen. Opened from the keyboard on a desktop, so there it appears at once. */
export function Capture() {
  const preset = useUi((s) => s.capture);
  const wide = useMedia(WIDE);
  const ref = useRef<HTMLDialogElement>(null);
  const close = () => useUi.setState({ capture: null });
  useEffect(() => { if (preset && !ref.current?.open) ref.current?.showModal(); }, [preset, wide]);
  useKeyboard(ref, !!preset && !wide);
  if (!preset) return null;
  const { hint, ...defaults } = preset;
  return (
    <dialog key={String(wide)} ref={ref} className={wide ? 'palette' : 'composer'} aria-label="ضيف شي جديد" onCancel={close} onPointerDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      {wide
        ? <QuickLine full autoFocus defaults={defaults} placeholder={hint ?? (defaults.time ? 'شو الموعد؟' : 'شو بدك تضيف؟')} onAdded={(stay) => { if (!stay) close(); }} />
        : <Composer preset={defaults.time && !hint ? { ...preset, hint: 'شو الموعد؟' } : preset} />}
    </dialog>
  );
}
