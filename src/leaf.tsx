import { animate, AnimatePresence, motion, useMotionValue, useReducedMotion, type MotionStyle, type TargetAndTransition, type Variants } from 'motion/react';
import { useEffect, useState, type ReactNode } from 'react';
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

/* ---------- turning pages ---------- */

/** Which way time went at the last change: 1 forward, -1 back. */
function useWay(at: string): number {
  const [last, set] = useState({ at, way: 0 });
  if (last.at === at) return last.way;
  const way = at > last.at ? 1 : -1;
  set({ at, way });
  return way;
}

const TURN = 0.42;
const LYING = { rotateX: 0, zIndex: 1 }, RAISED = { rotateX: 91, zIndex: 3 };
const landing: TargetAndTransition = { ...LYING, transition: { duration: TURN, ease: [0.23, 1, 0.32, 1], zIndex: { duration: 0, delay: TURN } } };
/** Forward, the page lifts over the binding and the next one is under it. Back, the one before comes down on top. */
const leave = (way: number): TargetAndTransition => (way > 0
  ? { ...RAISED, transition: { duration: TURN, ease: [0.5, 0.1, 0.7, 0.6], zIndex: { duration: 0 } } }
  : { zIndex: 0, opacity: 0, transition: { zIndex: { duration: 0 }, opacity: { duration: 0, delay: TURN } } });
const turning: Variants = { from: (way: number) => (way < 0 ? RAISED : LYING), on: landing, gone: leave };
const fading: Variants = { from: { opacity: 0 }, on: { opacity: 1 }, gone: { opacity: 0, transition: { duration: 0.12 } } };

/** A sheet that turns like the pad's page when `at` moves on, for the week, the month and the year on a desktop. */
export function Turning({ at, children }: { at: string; children: ReactNode }) {
  const still = useReducedMotion();
  const way = useWay(at);
  return (
    <div className="turning">
      <AnimatePresence initial={false} custom={way}>
        <motion.div key={at} custom={way} variants={still ? fading : turning} initial="from" animate="on" exit="gone">{children}</motion.div>
      </AnimatePresence>
    </div>
  );
}

/* ---------- the pad ---------- */

/** A page on its way out is drawn with its last props, so how it should leave has to reach it through `custom`. */
type Out = { way: number; rip: boolean; leafs: boolean; still: boolean };
const paging: Variants = {
  from: ({ way, rip, leafs }: Out) => (leafs && !rip && way < 0 ? RAISED : LYING),
  on: landing,
  gone: ({ way, rip, leafs, still }: Out) => (leafs && !rip ? leave(way) : tear(still)(rip)),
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

/** The tear-off pad. When `tearing` is set, changing the day rips the page off; with `turns` any other change leafs through it. */
export function Pad({ iso, tearing, onTorn, turns }: { iso: ISO; tearing?: boolean; onTorn?: () => void; turns?: boolean }) {
  const still = !!useReducedMotion();
  const out: Out = { way: useWay(iso), rip: !!tearing, leafs: !!turns && !still, still };
  const n = layers(iso);
  return (
    <div className="pad" aria-label={`${DAYS[weekday(iso)]} ${dayOf(iso)} ${MONTHS[monthOf(iso)]} ${yearOf(iso)}`} role="img">
      <div className="binding"><i /><span>{num(yearOf(iso))}</span><i /></div>
      <div className="leaves">
        {Array.from({ length: n }, (_, i) => <div key={i} className="under" style={{ transform: `translateY(${(i + 1) * 4}px)`, zIndex: -i - 1 }} />)}
        <AnimatePresence initial={false} custom={out} onExitComplete={onTorn}>
          <motion.div
            key={iso} className="leaf-wrap" style={{ transformOrigin: '12% 0%' }} custom={out} variants={paging}
            initial={turns ? 'from' : false} animate={turns ? 'on' : undefined} exit="gone"
          >
            <Face iso={iso} />
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

/** Something hung from a nail on the wall by its two holes, `at` this far in from its sides. A pointer passing over sets it swinging, and it comes to rest by itself. */
export function Hung({ drop, at = 19.4, children, className = '' }: { drop: number; at?: number; children: ReactNode; className?: string }) {
  const still = useReducedMotion();
  const turn = useMotionValue(0);
  const push = (speed: number) => {
    if (!still) animate(turn, 0, { type: 'spring', stiffness: 26, damping: 1.7, restDelta: 0.03, velocity: Math.max(-26, Math.min(26, turn.getVelocity() + speed)) });
  };
  // Just hung up.
  useEffect(() => { if (!still) { turn.set(-2.2); push(0); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <motion.div className={`hung ${className}`} style={{ rotate: turn, '--drop': `${drop}px` } as MotionStyle} onPointerEnter={(e) => { if (e.pointerType === 'mouse') push(-e.movementX * 1.6); }}>
      <svg className="twine" aria-hidden><line x1="50%" y1="0" x2={`${at}%`} y2="100%" /><line x1="50%" y1="0" x2={`${100 - at}%`} y2="100%" /></svg>
      {children}
    </motion.div>
  );
}
