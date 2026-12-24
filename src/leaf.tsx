import { AnimatePresence, motion, useReducedMotion, type TargetAndTransition } from 'motion/react';
import type { ISO } from './types';
import { DAYS, dayOf, diffDays, fmtHijri, MONTHS, monthOf, num, weekday, yearOf } from './lib/dates';

/** Leaves still on the pad: the stack under the page gets thinner as the year goes by. */
const layers = (iso: ISO) => Math.ceil((diffDays(iso, `${yearOf(iso)}-12-31`) + 1) / 61);

/** How a page leaves: ripped down from its corner, or simply gone. */
export const tear = (still: boolean, fall = 620) => (rip?: boolean): TargetAndTransition =>
  !rip ? { opacity: 0, zIndex: 0, transition: { duration: 0 } }
  : still ? { opacity: 0, zIndex: 2, transition: { duration: 0.2 } }
  : {
      zIndex: 2,
      rotate: [0, -7, -9, -24],
      y: [0, 10, 26, fall],
      x: [0, 0, -6, -90],
      opacity: [1, 1, 1, 0],
      transition: { duration: 0.95, times: [0, 0.28, 0.4, 1], ease: ['easeOut', 'linear', [0.5, 0, 0.9, 0.6]] },
    };

function Face({ iso }: { iso: ISO }) {
  return (
    <div className={`leaf ${weekday(iso) === 5 ? 'friday' : ''}`}>
      <span className="leaf-day">{DAYS[weekday(iso)]}</span>
      <span className="leaf-num">{num(dayOf(iso))}</span>
      <span className="leaf-month">{MONTHS[monthOf(iso)]}</span>
      <span className="leaf-hijri">{fmtHijri(iso)}</span>
    </div>
  );
}

/** The tear-off pad. When `tearing` is set, changing the day rips the page off. */
export function Pad({ iso, tearing, onTorn }: { iso: ISO; tearing?: boolean; onTorn?: () => void }) {
  const still = useReducedMotion();
  const n = layers(iso);
  return (
    <div className="pad" aria-label={`${DAYS[weekday(iso)]} ${dayOf(iso)} ${MONTHS[monthOf(iso)]} ${yearOf(iso)}`} role="img">
      <div className="binding"><i /><span>{num(yearOf(iso))}</span><i /></div>
      <div className="leaves">
        {Array.from({ length: n }, (_, i) => <div key={i} className="under" style={{ transform: `translateY(${(i + 1) * 4}px)`, zIndex: -i - 1 }} />)}
        <AnimatePresence initial={false} custom={tearing} onExitComplete={onTorn}>
          <motion.div
            key={iso} className="leaf-wrap" style={{ transformOrigin: '12% 0%' }}
            variants={{ gone: tear(!!still) }}
            exit="gone"
          >
            <Face iso={iso} />
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
