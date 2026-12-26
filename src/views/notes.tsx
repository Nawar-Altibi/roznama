import { ArchiveRestore, ArrowDownWideNarrow, ChevronDown, ChevronRight, Copy, Link as LinkIcon, ListChecks, ListPlus, NotebookPen, Palette, Pencil, Pin, PinOff, Plus, Share2, Trash2 } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { useLocation, useNavigate, useParams, type NavigateFunction } from 'react-router-dom';
import type { Note, NoteGroup, Step } from '../types';
import { count, fmtNear, num, toISO } from '../lib/dates';
import { inOrder, isBlank, KEEP, linksIn, nameOf, newestFirst, nextInList } from '../lib/notes';
import { addGroup, arrangeNotes, dropBlank, notes as side, place, removeGroup, setGroup, useNotes, useNotesView, write } from '../notes';
import { Sorted, Sorter, SortHint, useGrip, useGround, useIds, type Grip } from '../sort';
import { openSheet, toast, undoable, useStore } from '../store';
import { AutoText, Empty, Field, Head, Sheet, StepList, Top, useMedia, useToday, WIDE } from '../ui';
import { Photos, Picture } from './photos';

/* Notes: slips of paper, each in a group or in none. A pinned one hangs from the wall's own nail. */

const PIN = 'pin';
const FREE = 'free';
/** With several groups on one page each shows only its first few; the rest are one tap away. */
const FEW = 8;

const howMany = (n: number) => count(n, 'ملاحظة وحدة', 'ملاحظتين', 'ملاحظات');
const colorOf = (g?: Pick<NoteGroup, 'color'>) => (g ? `var(--a${g.color % 6})` : 'var(--soft)');
/** A note in a colour of its own is that colour; one in a group has a breath of the group's. */
const paper = (color?: number, group?: NoteGroup) => ({ className: color !== undefined ? 'in-color' : group ? 'in-group' : '', style: { '--c': colorOf(color !== undefined ? { color } : group) } as CSSProperties });
const COLORS = [0, 1, 2, 3, 4, 5];

let left = 0; // how far down the list was when a note was opened
const open = (go: NavigateFunction, id: string) => { left = scrollY; go(`/notes/${id}`, { state: 'list' }); };
/** A blank page. It becomes a note with the first letter. From inside another note it takes that one's place, so the way back is still the list. */
export const newNote = (go: NavigateFunction, inside?: unknown) => (inside ? go(`/notes/${crypto.randomUUID()}`, { replace: true, state: inside }) : open(go, crypto.randomUUID()));

/* ---------- the groups, in one line ---------- */

function GroupChips({ value, onPick, all, counts }: { value: string | null; onPick: (id: string | null) => void; /** With «الكل» first, to look through them. */ all?: boolean; counts?: Map<string, number> }) {
  const groups = inOrder(useNotes((s) => s.groups));
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const strip = useRef<HTMLDivElement>(null);
  // The one in use is never out of sight.
  useEffect(() => { strip.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [value]);
  const add = (e?: FormEvent) => {
    e?.preventDefault();
    if (name.trim()) onPick(addGroup(name.trim()));
    setName('');
    setNaming(false);
  };
  return (
    <div className="chips groups" ref={strip}>
      {all && <button type="button" className="chip" aria-pressed={value === null} onClick={() => onPick(null)}>الكل</button>}
      {groups.map((g) => (
        <button key={g.id} type="button" className="chip dot" aria-pressed={g.id === value} style={{ '--c': colorOf(g) } as CSSProperties} onClick={() => onPick(!all && g.id === value ? null : g.id)}>
          {g.name}{!!counts?.get(g.id) && <small>{num(counts.get(g.id)!)}</small>}
        </button>
      ))}
      {naming
        ? <form onSubmit={add}><input className="chip" autoFocus value={name} maxLength={30} placeholder="اسم المجموعة" aria-label="اسم المجموعة" enterKeyHint="done" onChange={(e) => setName(e.target.value)} onBlur={() => add()} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setName(''); setNaming(false); } }} /></form>
        : <button type="button" className="chip" onClick={() => setNaming(true)}><Plus aria-hidden />مجموعة</button>}
    </div>
  );
}

/* ---------- all of them ---------- */

export function Notes() {
  const go = useNavigate();
  const wide = useMedia(WIDE);
  const { notes, groups, ready } = useNotes();
  const { at, whole } = useNotesView();
  // Coming back from a note, the list is where it was left.
  useEffect(() => { const y = left; left = 0; if (y) requestAnimationFrame(() => scrollTo(0, y)); }, []);
  if (!ready) return <Head title="ملاحظات" />;

  const live = inOrder(notes.filter((n) => !n.gone));
  const gone = notes.filter((n) => n.gone).sort((a, b) => b.gone!.localeCompare(a.gone!) || b.edited - a.edited);
  const here = groups.find((g) => g.id === at);
  const counts = new Map(groups.map((g) => [g.id, live.filter((n) => n.groupId === g.id).length]));
  const seen = here ? live.filter((n) => n.groupId === here.id) : live;
  const loose = seen.filter((n) => !n.pin);
  const shown = here ? [here] : inOrder(groups);
  const lists: Record<string, Note[]> = {
    [PIN]: seen.filter((n) => n.pin),
    ...(here ? {} : { [FREE]: loose.filter((n) => !n.groupId) }),
    ...Object.fromEntries(shown.map((g) => [g.id, loose.filter((n) => n.groupId === g.id)])),
  };
  const first = (list: string) => (here || !groups.length || list === PIN || (list === FREE && whole) ? lists[list] : lists[list].slice(0, FEW));
  const by = new Map(live.map((n) => [n.id, n]));
  const drop = (id: string, list: string, ids: string[]) => {
    if (!lists[list].some((n) => n.id === id)) place(id, list === PIN ? { pin: true } : { pin: undefined, groupId: list === FREE ? undefined : list });
    // Those not on the page keep their place after the ones that are.
    arrangeNotes([...ids, ...lists[list].slice(first(list).length).map((n) => n.id)]);
  };
  const newest = newestFirst(loose);
  const pick = (id: string | null) => useNotesView.setState({ at: id });
  const wall = (list: string, none?: string) => <Wall list={list} by={by} none={none} tagged={list === PIN && !here} groups={groups} />;
  return (
    <>
      <Head title="ملاحظات" foot={<GroupChips all value={here?.id ?? null} counts={counts} onPick={pick} />}>
        {here && <button className="icon-btn" aria-label={`عدّل مجموعة ${here.name}`} title="عدّل المجموعة" onClick={() => openSheet({ type: 'note-group', id: here.id })}><Pencil /></button>}
      </Head>
      <button type="button" className="quick-open write-note" onClick={() => newNote(go)}><NotebookPen aria-hidden />اكتب ملاحظة…</button>
      {!seen.length && !groups.length && <Empty title="ما في ملاحظات لسا.">فكرة، رابط، شي ما بدك تنساه. اكتبها هلق ورتّبها بعدين.</Empty>}
      {!seen.length && here && <Empty title={`مجموعة «${here.name}» فاضية.`}>يلي بتكتبه وإنت هون بينحط فيها لحاله.</Empty>}
      <Sorter grid lists={Object.fromEntries(Object.keys(lists).map((k) => [k, first(k).map((n) => n.id)]))} can={() => true} onDrop={drop} lift={(id) => { const n = by.get(id); return n && <Slip note={n} group={groups.find((g) => g.id === n.groupId)} />; }}>
        {lists[PIN].length > 0 && <section className="group"><h2>مثبّتة</h2>{wall(PIN)}</section>}
        {!here && (lists[FREE].length > 0 || (groups.length > 0 && live.length > 0)) && (
          <section className="group">
            {(groups.length > 0 || lists[PIN].length > 0) && <h2>{groups.length > 0 ? 'بلا مجموعة' : 'الباقي'} <span>{num(lists[FREE].length)}</span></h2>}
            {wall(FREE, 'كلها مرتّبة بمجموعاتها.')}
            <More n={lists[FREE].length - first(FREE).length} onOpen={() => useNotesView.setState({ whole: true })} />
          </section>
        )}
        {(live.length > 0 || !here) && shown.map((g) => (here && !lists[g.id].length ? null : (
          <section key={g.id} className="group" style={{ '--c': colorOf(g) } as CSSProperties}>
            {(!here || lists[PIN].length > 0) && <h2>{here ? 'الباقي' : <button className="area-head" onClick={() => { pick(g.id); scrollTo(0, 0); }}>{g.name}</button>} <span>{num(lists[g.id].length)}</span></h2>}
            {wall(g.id, live.length ? 'اسحب لهون أي ملاحظة.' : 'لسا فاضية.')}
            <More n={lists[g.id].length - first(g.id).length} onOpen={() => { pick(g.id); scrollTo(0, 0); }} />
          </section>
        )))}
      </Sorter>
      {!wide && seen.length > 1 && <SortHint what="أي ملاحظة" />}
      {loose.length > 1 && newest.some((n, i) => n !== loose[i]) && (
        <button className="btn small quiet by-date" onClick={() => side.undoable('ترتبوا، الأحدث أول', () => arrangeNotes(newest.map((n) => n.id)))}><ArrowDownWideNarrow aria-hidden />رتّبهن، الأحدث أول</button>
      )}
      {!here && gone.length > 0 && <Gone notes={gone} />}
    </>
  );
}

const More = ({ n, onOpen }: { n: number; onOpen: () => void }) => (n > 0 ? <button className="btn small quiet more-notes" onClick={onOpen}>و{howMany(n)} كمان</button> : null);

function Wall({ list, by, none, tagged, groups }: { list: string; by: Map<string, Note>; none?: string; tagged: boolean; groups: NoteGroup[] }) {
  const ground = useGround(list);
  const { length } = useIds(list);
  return (
    <ul ref={ground.ref} className={`slips ${length ? '' : 'bare'} ${ground.over ? 'takes' : ''}`}>
      <Sorted list={list}>{(id) => {
        const n = by.get(id);
        return n && <Moving key={id} note={n} group={groups.find((g) => g.id === n.groupId)} tagged={tagged} />;
      }}</Sorted>
      {!length && none && <li className="none">{none}</li>}
    </ul>
  );
}

const Moving = (props: { note: Note; group?: NoteGroup; tagged: boolean }) => <Slip {...props} grip={useGrip(props.note.id)} as="li" />;

function Slip({ note, group, tagged, grip, as: Tag = 'div' }: { note: Note; group?: NoteGroup; tagged?: boolean; grip?: Grip; as?: 'li' | 'div' }) {
  const go = useNavigate();
  const steps = note.steps ?? [];
  const lead = note.title?.trim();
  const photo = note.photos?.[0];
  const { className, style } = paper(note.color, group);
  return (
    <Tag ref={grip?.ref as never} className={`slip ${className} ${note.pin ? 'pinned' : ''} ${photo ? 'has-photo' : ''} ${grip?.className ?? ''}`} style={{ ...style, ...grip?.style }}>
      {/* the grip's own keys move it; Enter and a tap open it */}
      <button {...grip?.handle} aria-label={`${nameOf(note)}${note.pin ? '، مثبّتة' : ''}`} aria-roledescription={undefined} onKeyDown={(e) => { if (e.key !== 'Enter') grip?.handle.onKeyDown?.(e); }} onClick={() => open(go, note.id)}>
        {photo && <span className="slip-photo"><Picture photo={photo} />{note.photos!.length > 1 && <b>{num(note.photos!.length)}</b>}</span>}
        {lead && <strong>{lead}</strong>}
        {note.text.trim() && <span className="slip-text">{note.text.trim()}</span>}
        {steps.length > 0 && <span className="slip-steps">{[...steps].sort((a, b) => Number(a.done) - Number(b.done)).slice(0, 4).map((s) => <span key={s.id} className={s.done ? 'is-done' : ''}>{s.title}</span>)}</span>}
        {tagged && group && <span className="tag" style={{ '--c': colorOf(group) } as CSSProperties}>{group.name}</span>}
      </button>
    </Tag>
  );
}

function Gone({ notes }: { notes: Note[] }) {
  return (
    <details className="group done-group">
      <summary><ChevronDown aria-hidden />المحذوفة <span>{num(notes.length)}</span></summary>
      <ul className="card">
        {notes.map((n) => (
          <li key={n.id} className="row"><span className="row-body"><span className="row-title">{nameOf(n)}</span></span><button className="btn small quiet" onClick={() => place(n.id, { gone: undefined })}><ArchiveRestore aria-hidden />رجّعها</button></li>
        ))}
      </ul>
      <p className="muted">بتنمسح لحالها بعد {num(KEEP)} يوم من حذفها.</p>
    </details>
  );
}

/* ---------- one of them ---------- */

export function NotePage() {
  const { id = '' } = useParams();
  return <OneNote key={id} id={id} />;
}

/** What is outside the note is the way back to the others: a tap beside it, or Esc. A drag that only ends there is not one. */
function useBeside(leave: () => void) {
  const now = useRef(leave);
  now.current = leave;
  useEffect(() => {
    const beside = (e: Event) => !(e.target as Element).closest?.('.note-box, a, button, input, textarea, label, dialog, .toast, .rail');
    let began = false;
    const down = (e: PointerEvent) => { began = e.isPrimary && !e.button && beside(e); };
    const click = (e: MouseEvent) => { if (began && beside(e)) now.current(); began = false; };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.isComposing && !document.querySelector('dialog[open], .dragging')) now.current(); };
    document.addEventListener('pointerdown', down);
    document.addEventListener('click', click);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('click', click); document.removeEventListener('keydown', key); };
  }, []);
}

/** Enter goes on with a list begun by hand, «- » or «١. », and ends it on an empty line. */
function goOn(e: InputEvent) {
  const el = e.target as HTMLTextAreaElement;
  const at = el.selectionStart;
  if (e.inputType !== 'insertLineBreak' || !e.cancelable || at !== el.selectionEnd) return;
  const from = el.value.lastIndexOf('\n', at - 1) + 1;
  const next = nextInList(el.value.slice(from, at));
  if (next === null) return;
  e.preventDefault();
  // As if typed, so that Ctrl Z takes it back.
  if (next) document.execCommand('insertText', false, `\n${next}`);
  else { el.setSelectionRange(from, at); document.execCommand('delete'); }
}

/** The words are saved with every letter, so there is no button to save them. */
function OneNote({ id }: { id: string }) {
  const go = useNavigate();
  const today = useToday();
  const touch = useMedia('(pointer: coarse)');
  const { notes, groups, ready } = useNotes();
  const from: unknown = useLocation().state;
  const addTask = useStore((s) => s.add);
  const note = notes.find((n) => n.id === id);
  const text = useRef<HTMLTextAreaElement>(null);
  const [list, setList] = useState(false);
  const [painting, paint] = useState(false);
  // What a new one starts with, until its first letter: the group being looked at, and a colour picked before writing.
  const [start, setStart] = useState<Pick<Note, 'groupId' | 'color'>>(() => ({ groupId: useNotesView.getState().at ?? undefined }));
  const blank = !note;
  // A new page is there to be written on at once; an old one is there to be read.
  useLayoutEffect(() => { if (ready && blank) text.current?.focus(); }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => dropBlank(id), [id]);
  useEffect(() => {
    const el = text.current;
    el?.addEventListener('beforeinput', goOn);
    return () => el?.removeEventListener('beforeinput', goOn);
  }, [ready]);
  const back = () => (from === 'list' ? go(-1) : go('/notes', { replace: true }));
  useBeside(back);
  if (!ready) return <Head title="ملاحظات" />;

  const { groupId, color } = note ?? start;
  const group = groups.find((g) => g.id === groupId);
  const put = (change: Partial<Note>) => write(id, note ? change : { ...start, groupId: group?.id, ...change });
  const set = (change: Pick<Partial<Note>, 'groupId' | 'color'>) => { if (note) place(id, change); else setStart({ ...start, ...change }); };
  const steps = note?.steps ?? [];
  const links = linksIn(note?.text ?? '');
  const keep = (next: Step[]) => put({ steps: next.length ? next : undefined });
  const bin = () => { side.undoable('انحذفت الملاحظة', () => place(id, { gone: today, pin: undefined })); back(); };
  // The note stays: the task only starts from it.
  const toTask = () => {
    let task = '';
    const title = nameOf(note!).slice(0, 300);
    const rest = note!.title?.trim() ? note!.text.trim() : note!.text.trim().slice(title.length).trim();
    undoable('صارت مهمة، والملاحظة ضلّت مكانها', () => {
      task = addTask('items', { kind: 'task', title, notes: rest || undefined, steps: steps.length ? steps.map((s) => ({ ...s, id: crypto.randomUUID() })) : undefined, photos: note!.photos });
    });
    openSheet({ type: 'item', id: task });
  };
  const words = note && [note.title?.trim(), note.text.trim(), steps.map((s) => `${s.done ? '✓' : '-'} ${s.title}`).join('\n')].filter(Boolean).join('\n\n');
  // On a phone it goes straight to another app, where the phone offers that; anywhere else it is copied.
  const sends = touch && 'share' in navigator;
  const send = () => {
    if (sends) void navigator.share({ text: words }).catch(() => {});
    else void navigator.clipboard.writeText(words!).then(() => toast('انتسخت الملاحظة'), () => toast('ما قدرنا ننسخها.'));
  };
  const look = paper(color, group);
  const live = note && !note.gone;
  return (
    <div className="note">
      <h1 className="sr">{note ? nameOf(note) : 'ملاحظة جديدة'}</h1>
      <Top>
        <div className="top-line">
          <button className="btn quiet to-notes" onClick={back}><ChevronRight aria-hidden />ملاحظات</button>
          <span className="grow" />
          {live && words && <button className="icon-btn" aria-label={sends ? 'ابعت الملاحظة' : 'انسخ الملاحظة'} title={sends ? 'ابعتها' : 'انسخها'} onClick={send}>{sends ? <Share2 /> : <Copy />}</button>}
          {live && <button className="icon-btn" aria-pressed={!!note.pin} aria-label={note.pin ? 'شيل التثبيت' : 'ثبّتها فوق'} title={note.pin ? 'شيل التثبيت' : 'ثبّتها فوق'} onClick={() => place(id, { pin: !note.pin || undefined })}>{note.pin ? <PinOff /> : <Pin />}</button>}
          {live && !isBlank(note) && <button className="icon-btn" aria-label="احذف الملاحظة" title="احذفها" onClick={bin}><Trash2 /></button>}
        </div>
      </Top>
      <article className={`card note-box ${look.className}`} style={look.style} onClick={(e) => { if (e.target === e.currentTarget) text.current?.focus(); }}>
        <textarea
          className="auto note-title" rows={1} maxLength={120} value={note?.title ?? ''} placeholder="العنوان" aria-label="العنوان" enterKeyHint="next"
          onChange={(e) => put({ title: e.target.value.replace(/\n/g, ' ') || undefined })}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); text.current?.focus(); } }}
        />
        <textarea ref={text} className="auto note-text" rows={1} maxLength={50_000} value={note?.text ?? ''} placeholder="اكتب يلي ببالك…" aria-label="الملاحظة" onChange={(e) => put({ text: e.target.value })} />
        {links.length > 0 && <div className="chips">{links.map((l) => <a key={l} className="chip" href={l} target="_blank" rel="noreferrer noopener" dir="ltr"><LinkIcon aria-hidden />{l.replace(/^https?:\/\/(www\.)?/, '').slice(0, 42)}</a>)}</div>}
        {(list || steps.length > 0) && <StepList label="شغلة" steps={steps} color="var(--c)" isOn={(s) => s.done} onToggle={(sid) => keep(steps.map((s) => (s.id === sid ? { ...s, done: !s.done } : s)))} onChange={keep} />}
        <Photos value={note?.photos} onChange={(photos) => put({ photos })}>
          {!list && !steps.length && <button className="chip" onClick={() => setList(true)}><ListChecks aria-hidden />قائمة</button>}
          <button className="chip" aria-expanded={painting} onClick={() => paint(!painting)}><Palette aria-hidden />اللون</button>
          {live && !isBlank(note) && <button className="chip" onClick={toTask}><ListPlus aria-hidden />اعمل منها مهمة</button>}
          {note?.gone && <button className="chip" onClick={() => place(id, { gone: undefined })}><ArchiveRestore aria-hidden />رجّعها من المحذوفة</button>}
        </Photos>
        {painting && (
          <div className="chips swatches" role="group" aria-label="لون الملاحظة">
            <button className="swatch no-color" aria-label={group ? 'لون مجموعتها' : 'بلا لون'} title={group ? 'لون مجموعتها' : 'بلا لون'} aria-pressed={color === undefined} style={{ '--c': group ? `color-mix(in oklab, ${colorOf(group)} 13%, var(--paper))` : 'var(--paper)' } as CSSProperties} onClick={() => set({ color: undefined })} />
            {COLORS.map((c) => <button key={c} className="swatch" style={{ '--c': `var(--a${c})` } as CSSProperties} aria-label={`لون ${num(c + 1)}`} aria-pressed={color === c} onClick={() => set({ color: c })} />)}
          </div>
        )}
        <footer>
          <GroupChips value={group?.id ?? null} onPick={(g) => set({ groupId: g ?? undefined })} />
          {note && <p className="muted">آخر كتابة: {fmtNear(toISO(new Date(note.edited)), today)}. بتنحفظ لحالها.</p>}
        </footer>
      </article>
    </div>
  );
}

/** A group's name and colour. */
export function GroupSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const g = useNotes((s) => s.groups.find((x) => x.id === id));
  const n = useNotes((s) => s.notes.filter((x) => x.groupId === id && !x.gone).length);
  if (!g) return null;
  return (
    <Sheet title="المجموعة" onClose={onClose} footer={(close) => (
      <button className="btn danger" onClick={() => close(() => side.undoable(`انحذفت مجموعة «${g.name}»${n ? '، وملاحظاتها ضلّت' : ''}`, () => removeGroup(id)))}><Trash2 aria-hidden />احذف المجموعة</button>
    )}>
      <AutoText className="title" value={g.name} required maxLength={30} aria-label="اسم المجموعة" onSave={(name) => setGroup(id, { name })} />
      <Field label="لونها" group><div className="chips swatches">{COLORS.map((c) => <button key={c} className="swatch" style={{ '--c': `var(--a${c})` } as CSSProperties} aria-label={`لون ${num(c + 1)}`} aria-pressed={g.color % 6 === c} onClick={() => setGroup(id, { color: c })} />)}</div></Field>
      {n > 0 && <p className="muted">فيها {howMany(n)}. إذا حذفت المجموعة بيضلّوا، بس بلا مجموعة.</p>}
    </Sheet>
  );
}
