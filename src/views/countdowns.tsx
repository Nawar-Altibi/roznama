import { Hourglass, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { Item } from '../types';
import { addDays, fmtFull, fmtNear, fmtTime, toISO } from '../lib/dates';
import { countdowns, face, layersLeft, nextOn, type Count } from '../lib/count';
import { onceEach } from '../lib/google';
import { saveItem, useItems } from '../google';
import { openSheet, undoable } from '../store';
import { Empty, Head, useArea, useColor, useMedia, useNow, WIDE } from '../ui';
import { QuickAdd } from '../quick-add';
import { Hung, tear } from '../leaf';
import { Picture } from './photos';

/** The number each pad showed when it was last looked at, on this device. */
const SEEN = 'roznama-leaves';
const seen = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(SEEN) ?? '{}'); } catch { return {}; } };

/** Starts on the leaf seen last time, then tears down to today's. */
function useLeaf(id: string, days: number): number {
  const [shown, setShown] = useState(() => { const was = seen()[id]; return was > days ? was : days; });
  useEffect(() => {
    const t = setTimeout(() => {
      setShown(days);
      try { localStorage.setItem(SEEN, JSON.stringify({ ...seen(), [id]: days })); } catch { /* full: it only means no tearing */ }
    }, shown === days ? 0 : 700);
    return () => clearTimeout(t);
  }, [id, days, shown]);
  return shown;
}

function MiniPad({ c }: { c: Count }) {
  const still = useReducedMotion();
  const days = useLeaf(c.item.id, c.days);
  const { big, unit } = face(days === c.days ? c : { ...c, days, minutes: null });
  return (
    <span className="mini-pad" aria-hidden>
      <span className="binding"><i /><i /></span>
      <span className="leaves">
        {Array.from({ length: layersLeft(days) }, (_, i) => <span key={i} className="under" style={{ transform: `translateY(${(i + 1) * 3}px)`, zIndex: -i - 1 }} />)}
        <AnimatePresence initial={false} custom>
          <motion.span key={days} className="leaf-wrap" style={{ transformOrigin: '12% 0%' }} variants={{ gone: tear(!!still, 260) }} exit="gone">
            <span className="leaf"><b className={big.length > 3 ? 'long' : ''}>{big}</b><span>{unit}</span></span>
          </motion.span>
        </AnimatePresence>
      </span>
    </span>
  );
}

function CountCard({ c, drop }: { c: Count; drop?: number }) {
  const { item, on } = c;
  const area = useArea(item);
  const color = useColor(item);
  const today = toISO(new Date());
  const { big, unit } = face(c);
  const when = `${fmtNear(on, today)}${item.time ? `، ${fmtTime(item.time)}` : ''}`;
  return (
    <button className="count" style={{ '--c': area || item.source ? color : 'var(--rose)' } as CSSProperties} aria-label={`${item.title}: ${big} ${unit}، ${when}`} onClick={() => openSheet({ type: 'item', id: item.id, on })}>
      <Held drop={drop} photo={!!item.photos?.[0]}>
        {item.photos?.[0] && <Picture photo={item.photos[0]} className="count-photo" />}
        <MiniPad c={c} />
      </Held>
      <strong>{item.title}</strong>
      <small>{when}</small>
    </button>
  );
}

/** On the desktop's wall each pad has its own nail. */
const Held = ({ drop, photo, children }: { drop?: number; photo: boolean; children: ReactNode }) => (drop
  ? <Hung drop={drop} at={photo ? 14 : 24.4} className={`count-pad ${photo ? 'with-photo' : ''}`}>{children}</Hung>
  : <span className="count-pad">{children}</span>);
/** Nobody hangs things at one height. */
const DROPS = [26, 46, 34, 58, 30, 50];

/** The nearest ones, on today's page. */
export function CountStrip() {
  const now = useNow();
  const list = countdowns(useItems(), now);
  if (!list.length) return null;
  return (
    <section className="counts-strip" aria-label="العدّ التنازلي">
      <h2><Link to="/countdowns">العدّ التنازلي</Link></h2>
      <ul>{list.slice(0, 6).map((c) => <li key={c.item.id}><CountCard c={c} /></li>)}</ul>
    </section>
  );
}

export function Countdowns() {
  const now = useNow();
  const wide = useMedia(WIDE);
  const items = useItems();
  const today = toISO(now);
  const list = countdowns(items, now);
  const set = (i: Item, countdown?: true) => saveItem(i, { countdown });
  const coming = onceEach(items, addDays(today, 1))
    .filter((i) => !i.countdown && i.kind === 'event' && (!i.repeat || i.repeat.every === 'year'))
    .flatMap((i) => { const on = nextOn(i, today); return on && on > today ? [{ i, on }] : []; })
    .sort((a, b) => a.on.localeCompare(b.on) || (a.i.time ?? '').localeCompare(b.i.time ?? ''))
    .slice(0, 8);
  const pads = (
    <>
      <QuickAdd defaults={{ countdown: true }} placeholder="شو ناطر؟ مثلاً: سفرة إسطنبول ٥ شباط" />
      {list.length > 0 && (
        <ul className="counts">
          {list.map((c, i) => (
            <li key={c.item.id} style={wide ? { '--drop': `${DROPS[i % 6]}px` } as CSSProperties : undefined}>
              <CountCard c={c} drop={wide ? DROPS[i % 6] : undefined} />
              <button className="shot-x" aria-label={`وقّف العدّ: ${c.item.title}`} onClick={() => undoable('وقف العدّ، والموعد بمحلّه', () => set(c.item))}><X /></button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
  return (
    <>
      <Head title="العدّ التنازلي" foot={wide && pads} />
      {!wide && pads}
      {!list.length && (
        <Empty title="شو أكتر شي ناطره؟">اكتبه فوق مع تاريخه، وبتنقطع ورقة كل يوم لحتى يوصل. وإذا حطيتله صورة بتتعلّق فوق الورقة.</Empty>
      )}
      {coming.length > 0 && (
        <section className="group">
          <h2>أو عدّ لموعد مكتوب من قبل</h2>
          <ul className="card">
            {coming.map(({ i, on }) => (
              <li key={i.id} className="coming">
                <span><strong>{i.title}</strong><small>{fmtFull(on)}</small></span>
                <button className="btn small quiet" onClick={() => undoable('بلّش العدّ', () => set(i, true))} aria-label={`عدّ ل${i.title}`}><Hourglass aria-hidden />عدّ</button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
