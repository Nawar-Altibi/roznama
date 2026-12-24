import { CalendarDays, CheckCircle2, CornerDownLeft, Flame, Folder, Search as SearchIcon, Target, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { fmtNear } from './lib/dates';
import { useItems } from './google';
import { onceEach } from './lib/google';
import { openSheet, useStore, useUi } from './store';
import { useToday } from './ui';

const fold = (s: string) => s.replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').toLowerCase();

interface Hit { id: string; icon: ReactNode; title: string; note?: string; open: () => void }

export function Search() {
  const on = useUi((s) => s.search);
  const ref = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);
  const go = useNavigate();
  const today = useToday();
  const { projects, goals, habits } = useStore();
  const items = useItems();
  const close = () => { useUi.setState({ search: false }); setQ(''); setAt(0); };
  useEffect(() => { if (on && !ref.current?.open) ref.current?.showModal(); }, [on]);

  const hits = useMemo<Hit[]>(() => {
    const words = fold(q).split(/\s+/).filter(Boolean);
    const match = (...t: (string | undefined)[]) => { const x = fold(t.filter(Boolean).join(' ')); return words.every((w) => x.includes(w)); };
    if (!words.length) return [];
    return [
      ...projects.filter((p) => match(p.title, p.notes)).map((p) => ({ id: p.id, icon: <Folder />, title: p.title, note: 'مشروع', open: () => go(`/projects/${p.id}`) })),
      ...goals.filter((g) => match(g.title, g.why)).map((g) => ({ id: g.id, icon: <Target />, title: g.title, note: 'هدف', open: () => openSheet({ type: 'goal', id: g.id }) })),
      ...habits.filter((h) => match(h.title)).map((h) => ({ id: h.id, icon: <Flame />, title: h.title, note: 'عادة', open: () => openSheet({ type: 'habit', id: h.id }) })),
      ...onceEach(items.filter((i) => match(i.title, i.notes, i.source?.where)), today).sort((a, b) => Number(!!a.doneOn) - Number(!!b.doneOn) || (b.date ?? '').localeCompare(a.date ?? '')).map((i) => ({
        id: i.id, icon: i.kind === 'event' ? <CalendarDays /> : <CheckCircle2 />, title: i.title, note: i.doneOn ? 'خلصت' : i.date ? fmtNear(i.date, today) : 'بلا موعد',
        open: () => openSheet({ type: 'item', id: i.id }),
      })),
    ].slice(0, 30);
  }, [q, items, projects, goals, habits, today, go]);

  if (!on) return null;
  const pick = (h?: Hit) => { if (h) { close(); h.open(); } };
  return (
    <dialog ref={ref} className="palette search" aria-label="بحث" onCancel={close} onPointerDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="quick-line">
        <SearchIcon aria-hidden />
        <input
          autoFocus value={q} placeholder="دوّر على مهمة، موعد، مشروع، هدف…" aria-label="بحث" role="combobox" aria-expanded={hits.length > 0} aria-controls="hits" aria-activedescendant={hits[at] ? `hit-${at}` : undefined}
          onChange={(e) => { setQ(e.target.value); setAt(0); }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setAt(Math.min(at + 1, hits.length - 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setAt(Math.max(at - 1, 0)); }
            if (e.key === 'Enter') { e.preventDefault(); pick(hits[at]); }
          }}
        />
        <button className="icon-btn narrow-only" onClick={close} aria-label="سكّر البحث"><X /></button>
      </div>
      <ul id="hits" role="listbox" className="hits">
        {hits.map((h, i) => (
          <li key={h.id} id={`hit-${i}`} role="option" aria-selected={i === at} ref={i === at ? (el) => { el?.scrollIntoView({ block: 'nearest' }); } : undefined} onPointerMove={() => i !== at && setAt(i)} onClick={() => pick(h)}>
            {h.icon}<span>{h.title}</span><small className="muted">{h.note}</small>{i === at && <CornerDownLeft className="enter" aria-hidden />}
          </li>
        ))}
      </ul>
      {q.trim() && !hits.length && <p className="muted none">ما في شي بهالاسم.</p>}
    </dialog>
  );
}
