import {
  closestCenter, DndContext, DragOverlay, KeyboardSensor, MouseSensor, pointerWithin, TouchSensor, useDndContext, useDroppable, useSensor, useSensors,
  type CollisionDetection, type DragEndEvent, type DragOverEvent, type Modifier,
} from '@dnd-kit/core';
import { arrayMove, rectSortingStrategy, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { GripVertical } from 'lucide-react';
import { createContext, useContext, useEffect, useRef, useState, type CSSProperties, type HTMLAttributes, type ReactNode } from 'react';
import { knock } from './ui';

/* Putting things in order by hand: a long press on a phone, a pull with the mouse, or the grip with the arrow keys.
   A row can go from one list to another where the page allows it. Nothing here knows what the rows are. */

type Lists = Record<string, string[]>;
const LIST = 'list:';

/** By its grip a row comes at once; anywhere else it waits, so a finger can still scroll the page. */
class Finger extends TouchSensor {
  constructor(props: ConstructorParameters<typeof TouchSensor>[0]) {
    const held = props.event.target instanceof Element && props.event.target.closest('.grip');
    super(held ? { ...props, options: { ...props.options, activationConstraint: { distance: 3 } } } : props);
  }
}

const upright: Modifier = ({ transform }) => ({ ...transform, x: 0 });

const say = {
  screenReaderInstructions: { draggable: 'لترتّب بالكيبورد: اضغط مسافة، حرّك بالأسهم، واضغط مسافة مرة تانية لتتركها. Esc بترجّعها لمكانها.' },
  announcements: {
    onDragStart: () => 'مسكتها.',
    onDragOver: () => undefined,
    onDragEnd: () => 'انحطت بمكانها.',
    onDragCancel: () => 'رجعت لمكانها.',
  },
};

interface Now { ids: (list: string) => string[]; /** The list the held row is over, when it is not its own. */ target?: string; grid?: boolean }
const Sorting = createContext<Now>({ ids: () => [] });

interface SorterProps {
  lists: Lists;
  /** The row was let go in this list, which now runs in this order. */
  onDrop: (id: string, list: string, ids: string[]) => void;
  /** May this row go into that list? By default a row stays in its own. */
  can?: (id: string, list: string) => boolean;
  /** What follows the finger. Without it the row itself does. */
  lift?: (id: string) => ReactNode;
  /** Side by side, not one under the other. */
  grid?: boolean;
  children: ReactNode;
}

export function Sorter({ lists, onDrop, can = () => false, lift, grid, children }: SorterProps) {
  const [held, setHeld] = useState<{ id: string; lists: Lists; home?: string; target?: string } | null>(null);
  const now = held?.lists ?? lists;
  const many = Object.keys(lists).length > 1;
  const listOf = (id: string, all = now) => (id.startsWith(LIST) ? id.slice(LIST.length) : Object.keys(all).find((k) => all[k].includes(id)));

  // A row that has just changed lists moves everything under it; let that settle before looking again.
  const settling = useRef(false);
  useEffect(() => { const f = requestAnimationFrame(() => { settling.current = false; }); return () => cancelAnimationFrame(f); }, [now]);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(Finger, { activationConstraint: { delay: 220, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  /** First which list the finger is in, then which row of it is nearest. */
  const collide: CollisionDetection = (args) => {
    const id = String(args.active.id);
    if (settling.current) return [{ id }];
    const own = listOf(id);
    const open = (k?: string) => !!k && (k === own || can(id, k));
    const boxes = args.droppableContainers.filter((c) => String(c.id).startsWith(LIST) && open(listOf(String(c.id))));
    const inside = args.pointerCoordinates ? pointerWithin({ ...args, droppableContainers: boxes })[0] : undefined;
    const list = inside && listOf(String(inside.id));
    const rows = args.droppableContainers.filter((c) => !String(c.id).startsWith(LIST) && (list ? now[list]?.includes(String(c.id)) : open(listOf(String(c.id)))));
    return rows.length ? closestCenter({ ...args, droppableContainers: rows }) : inside ? [inside] : [];
  };
  const over = ({ active, over }: DragOverEvent) => {
    if (!held) return;
    const id = String(active.id);
    const from = listOf(id);
    const to = over ? listOf(String(over.id)) : undefined;
    const target = to === held.home ? undefined : to;
    if (!from || !to || from === to) { if (held.target !== target) setHeld({ ...held, target }); return; }
    const rest = now[to];
    const at = rest.indexOf(String(over!.id));
    const box = active.rect.current.translated;
    const under = at >= 0 && !!box && box.top + box.height / 2 > over!.rect.top + over!.rect.height / 2;
    const n = at < 0 ? rest.length : at + (under ? 1 : 0);
    settling.current = true;
    setHeld({ ...held, target, lists: { ...now, [from]: now[from].filter((x) => x !== id), [to]: [...rest.slice(0, n), id, ...rest.slice(n)] } });
  };
  const drop = ({ active, over }: DragEndEvent) => {
    setHeld(null);
    const id = String(active.id);
    const list = listOf(id);
    if (!held || !over) return;
    const to = list ?? listOf(String(over.id));
    if (!list) { if (to && can(id, to)) onDrop(id, to, now[to]); return; } // it had no place, and takes the list's own
    const at = now[list].indexOf(String(over.id));
    const ids = at < 0 ? now[list] : arrayMove(now[list], now[list].indexOf(id), at);
    if (listOf(id, lists) === list && ids.every((x, i) => x === lists[list][i])) return;
    learned();
    onDrop(id, list, ids);
  };
  return (
    <DndContext
      sensors={sensors} collisionDetection={collide} accessibility={say} modifiers={grid || many ? undefined : [upright]}
      onDragStart={({ active }) => { knock(); setHeld({ id: String(active.id), lists, home: listOf(String(active.id), lists) }); }} onDragOver={over} onDragEnd={drop} onDragCancel={() => setHeld(null)}
    >
      <Sorting value={{ ids: (k) => now[k] ?? [], target: held?.target, grid }}>{children}</Sorting>
      {lift && <DragOverlay dropAnimation={{ duration: 200, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' }}>{held && <div className="lifted">{lift(held.id)}</div>}</DragOverlay>}
    </DndContext>
  );
}

export const useIds = (list: string) => useContext(Sorting).ids(list);

/** The rows of one list, in the order they stand in now, even while one is on its way. */
export function Sorted({ list, children }: { list: string; children: (id: string) => ReactNode }) {
  const { ids, grid } = useContext(Sorting);
  const rows = ids(list);
  return <SortableContext id={list} items={rows} strategy={grid ? rectSortingStrategy : verticalListSortingStrategy}>{rows.map(children)}</SortableContext>;
}

/** The ground of a list. It takes a row even where there are none, and says so while one is over it. */
export function useGround(list: string) {
  const { setNodeRef } = useDroppable({ id: `${LIST}${list}` });
  const { target } = useContext(Sorting);
  const { active } = useDndContext();
  return { ref: setNodeRef, over: !!active && target === list };
}

export interface Grip {
  ref: (el: HTMLElement | null) => void;
  style: CSSProperties;
  className: string;
  /** For the row: the mouse and the finger. */
  on: Pick<HTMLAttributes<HTMLElement>, 'onMouseDown' | 'onTouchStart'>;
  /** For the grip: the same, and the keyboard. */
  handle: HTMLAttributes<HTMLButtonElement> & { ref: (el: HTMLElement | null) => void };
}

export function useGrip(id: string): Grip {
  const s = useSortable({ id, transition: { duration: 220, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' } });
  const { onKeyDown, ...on } = (s.listeners ?? {}) as Record<string, never>;
  const t = s.transform;
  return {
    ref: s.setNodeRef,
    style: { transform: t ? `translate3d(${Math.round(t.x)}px, ${Math.round(t.y)}px, 0)` : undefined, transition: s.transition },
    className: `movable ${s.isDragging ? 'dragging' : ''}`,
    on,
    handle: { ...s.attributes, ...on, onKeyDown, ref: s.setActivatorNodeRef } as Grip['handle'],
  };
}

export const Handle = ({ grip, label }: { grip: Grip; label: string }) => (
  <button type="button" className="grip" {...grip.handle} aria-label={`رتّب: ${label}`}><GripVertical aria-hidden /></button>
);

/* ---------- a word about it, until it has been done once ---------- */

const KNOWN = 'roznama-sorted';
const learned = () => { try { localStorage.setItem(KNOWN, '1'); } catch { /* it is only a hint */ } };
export const SortHint = ({ what, it = 'ها' }: { what: string; /** The pronoun for it. */ it?: string }) =>
  (localStorage.getItem(KNOWN) ? null : <p className="muted sort-hint">اضغط ضغطة طويلة على {what} واسحب{it} لترتّب{it}.</p>);
