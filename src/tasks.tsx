import { useDraggable } from '@dnd-kit/core';
import { ArrowDownWideNarrow } from 'lucide-react';
import { createContext, useContext, type ReactNode } from 'react';
import type { ISO, Item } from './types';
import { byRank } from './lib/plan';
import { Sorted, Sorter, SortHint, useGrip, useGround, useIds } from './sort';
import { undoable, useStore } from './store';
import { Row, useMedia, WIDE } from './ui';

/* Lists of tasks that are put in order by hand. What has an hour stands by its hour, so it is not among them. */

export interface Group {
  items: Item[];
  /** What changes in a task that is put here. Null: it does not belong here. Missing: nothing comes in. */
  put?: (item: Item) => Partial<Item> | null;
}
export const byHand = (i: Item) => i.kind === 'task' && !i.time && !i.google;

/** One task can stand in two lists (every day has its own copy of what repeats), so a row is named by its list as well. */
const rowId = (list: string, i: Item) => `${list}|${i.id}`;
const itemId = (row: string) => row.slice(row.indexOf('|') + 1);

const Rows = createContext<Map<string, Item>>(new Map());

/** `loose`: rows that can be carried to another list but have no place of their own in one. */
export function TaskSorter({ groups, loose = [], on, children }: { groups: Record<string, Group>; loose?: Item[]; on: ISO; children: ReactNode }) {
  const { patch, arrange } = useStore.getState();
  const rows = new Map(Object.entries(groups).flatMap(([list, g]) => g.items.map((i) => [rowId(list, i), i] as const)));
  for (const i of loose) rows.set(i.id, i);
  const put = (id: string, list: string) => { const i = rows.get(id); return i ? groups[list]?.put?.(i) : null; };
  return (
    <Sorter
      lists={Object.fromEntries(Object.entries(groups).map(([list, g]) => [list, g.items.map((i) => rowId(list, i))]))}
      can={(id, list) => !!put(id, list)}
      onDrop={(id, list, ids) => {
        const change = id.startsWith(`${list}|`) ? null : put(id, list);
        if (change) patch('items', itemId(id), change);
        arrange('items', ids.map(itemId));
      }}
      lift={(id) => { const i = rows.get(id); return i && <Row as="div" item={i} on={on} />; }}
    >
      <Rows value={rows}>{children}</Rows>
    </Sorter>
  );
}

interface ListProps { list: string; /** The day a tick counts for. */ on: ISO | ((i: Item) => ISO); before?: ReactNode; after?: ReactNode; showDate?: (i: Item) => boolean; tools?: (i: Item) => ReactNode; className?: string; none?: string }

export function TaskList({ list, on, before, after, showDate, tools, className = 'card', none }: ListProps) {
  const rows = useContext(Rows);
  const ground = useGround(list);
  const { length } = useIds(list);
  return (
    <ul ref={ground.ref} className={`${className} ${ground.over ? 'takes' : ''}`}>
      {before}
      <Sorted list={list}>{(id) => { const i = rows.get(id); return i && <OneTask key={id} id={id} item={i} on={typeof on === 'string' ? on : on(i)} showDate={showDate?.(i)}>{tools?.(i)}</OneTask>; }}</Sorted>
      {!length && none && <li className="none">{none}</li>}
      {after}
    </ul>
  );
}

function OneTask({ id, item, on, showDate, children }: { id: string; item: Item; on: ISO; showDate?: boolean; children?: ReactNode }) {
  return <Row item={item} on={on} showDate={showDate} grip={useGrip(id)}>{children}</Row>;
}

/** In a week's narrow columns: the row as it is, inside something that moves. */
export function SmallList({ list, on, loose }: { list: string; on: ISO; loose: Item[] }) {
  const rows = useContext(Rows);
  return (
    <>
      {loose.map((i) => <Loose key={i.id} item={i} on={on} />)}
      <Sorted list={list}>{(id) => { const i = rows.get(id); return i && <Small key={id} id={id} item={i} on={on} />; }}</Sorted>
    </>
  );
}
function Small({ id, item, on }: { id: string; item: Item; on: ISO }) {
  const g = useGrip(id);
  return <li ref={g.ref} style={g.style} className={g.className} {...g.on}><Row as="div" item={item} on={on} /></li>;
}
/** Repeating items stay put: their days come from the repeat, not from where they are dropped. Google's are moved there. */
function Loose({ item, on }: { item: Item; on: ISO }) {
  const fixed = !!item.repeat || !!item.google;
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: fixed ? `${on}/${item.id}` : item.id, disabled: fixed });
  return <li ref={setNodeRef} {...listeners} className={`movable ${isDragging ? 'dragging' : ''}`}><Row as="div" item={item} on={on} /></li>;
}

/** One tap puts a list in order of priority. It is there only when that would change something. */
export function RankSort({ items }: { items: Item[] }) {
  const best = byRank(items);
  if (best.every((x, i) => x === items[i])) return null;
  return (
    <button className="btn small quiet" onClick={() => undoable('ترتبوا حسب الأولوية', () => useStore.getState().arrange('items', best.map((i) => i.id)))}>
      <ArrowDownWideNarrow aria-hidden />حسب الأولوية
    </button>
  );
}

/** On a phone nothing shows that a row can be moved, so it is said once. */
export const TaskHint = ({ of }: { of: Item[] }) => (useMedia(WIDE) || of.length < 2 ? null : <SortHint what="أي مهمة" />);
