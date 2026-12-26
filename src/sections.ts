import { BookOpen, CalendarDays, CalendarRange, Flame, Folder, Grid3x3, Hourglass, Inbox, Library, NotebookPen, Podcast, Sprout, StickyNote, Target, type LucideIcon } from 'lucide-react';
import { useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { useStore } from './store';
import type { SectionKey, Settings } from './types';

/* Every section of the app, once: the desktop's menu, the phone's tabs and the switches in the settings are all made
   from this. Today is not among them, because it cannot be hidden. */

export interface Section {
  key: SectionKey;
  to: string;
  name: string;
  /** Its name on a phone's tab, where it is shorter. */
  tab?: string;
  Icon: LucideIcon;
  /** What it is for, to someone who has not used it. */
  say: string;
}
interface Group { name: string; Icon: LucideIcon; parts: Section[] }

export const GROUPS: Group[] = [
  { name: 'الروزنامة', Icon: CalendarDays, parts: [
    { key: 'week', to: '/week', name: 'الأسبوع', Icon: CalendarDays, say: 'سبع أيام قدامك، وكل يوم بمهامه' },
    { key: 'month', to: '/month', name: 'الشهر', Icon: Grid3x3, say: 'الشهر كله بورقة' },
    { key: 'year', to: '/year', name: 'السنة', Icon: CalendarRange, say: 'كل أيام السنة، وكلمتها' },
    { key: 'countdowns', to: '/countdowns', name: 'العدّ التنازلي', tab: 'العدّ', Icon: Hourglass, say: 'كم يوم ضل لشي ناطرينه' },
  ] },
  { name: 'الخطة', Icon: Target, parts: [
    { key: 'tasks', to: '/tasks', name: 'المهام', Icon: Inbox, say: 'كل المهام، ويلي لسا بلا موعد' },
    { key: 'projects', to: '/projects', name: 'المشاريع', Icon: Folder, say: 'شغل كبير مقسوم خطوات' },
    { key: 'goals', to: '/goals', name: 'الأهداف', Icon: Target, say: 'أهداف السنة والشهر' },
    { key: 'areas', to: '/areas', name: 'جوانب حياتي', tab: 'الجوانب', Icon: Sprout, say: 'ديني، صحتي، شغلي، أهلي' },
  ] },
  { name: 'العادات', Icon: Flame, parts: [
    { key: 'habits', to: '/habits', name: 'العادات', Icon: Flame, say: 'شي بتعمله كل يوم وبتعلّم عليه' },
    { key: 'books', to: '/books', name: 'كتبي', Icon: BookOpen, say: 'شو عم تقرأ، ولأي صفحة وصلت' },
    { key: 'podcasts', to: '/podcasts', name: 'بودكاست', Icon: Podcast, say: 'شو عم تسمع، ووين وقفت' },
  ] },
  { name: 'ملاحظات', Icon: NotebookPen, parts: [
    { key: 'notes', to: '/notes', name: 'ملاحظات', Icon: NotebookPen, say: 'أفكار وصور بمجموعات' },
  ] },
];
export const SECTIONS = GROUPS.flatMap((g) => g.parts);

export interface Tab { to: string; name: string; Icon: LucideIcon; parts: Section[] }
type Hidden = Settings['hidden'];
const TODAY: Tab = { to: '/', name: 'اليوم', Icon: StickyNote, parts: [] };

/** The phone's tabs with what is hidden left out. A tab with one part left takes its name, one with none goes. */
export function tabsOf(hidden: Hidden): Tab[] {
  return [TODAY, ...GROUPS.flatMap((g) => {
    const parts = g.parts.filter((p) => !hidden?.[p.key]);
    if (!parts.length) return [];
    const [one] = parts;
    const name = parts.length === 1 ? { name: one.tab ?? one.name, Icon: one.Icon }
      : parts.some((p) => p.key === 'habits') || g.name !== 'العادات' ? { name: g.name, Icon: g.Icon }
      : { name: 'مكتبتي', Icon: Library }; // the books and the podcasts, without the habits
    return [{ ...name, to: one.to, parts }];
  })];
}
export const useTabs = (): Tab[] => { const hidden = useStore((s) => s.settings.hidden); return useMemo(() => tabsOf(hidden), [hidden]); };
export const useShown = (key: SectionKey): boolean => useStore((s) => !s.settings.hidden?.[key]);
/** Which tab a page is under, or -1: the settings, and a hidden section reached by a link. */
export const tabOf = (tabs: Tab[], path: string): number =>
  (path === '/' || path.startsWith('/day') ? 0 : tabs.findIndex((t) => t.parts.some((p) => path === p.to || path.startsWith(`${p.to}/`))));
/** The tab over a page. A hidden section opened from a link still says what it is. */
export function useTabOver(path: string): Pick<Tab, 'name' | 'parts'> {
  const tabs = useTabs();
  return tabs[tabOf(tabs, path)] ?? { name: '', parts: SECTIONS.filter((x) => path.startsWith(x.to)) };
}
/** One part alone is named by the bar over the page, so the page need not say the same again. */
export function useSaid(title: unknown): boolean {
  const { parts } = useTabOver(useLocation().pathname);
  return parts.length === 1 && parts[0].name === title;
}
