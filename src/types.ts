/** A local calendar day, YYYY-MM-DD. Plain strings sort and compare correctly. */
export type ISO = string;

export type Repeat = { every: 'day' | 'week' | 'month' | 'year'; days?: number[] };

/** A task (you tick it) or an event (it happens at a time). */
export interface Item {
  id: string;
  kind: 'task' | 'event';
  title: string;
  notes?: string;
  date?: ISO;
  /** Planned for a week but no day chosen yet: the first day of that week. */
  week?: ISO;
  time?: string;
  minutes?: number;
  star?: boolean;
  projectId?: string;
  goalId?: string;
  areaId?: string;
  repeat?: Repeat;
  /** The day it was finished (one-off tasks). */
  doneOn?: ISO;
  /** Days finished (repeating tasks). */
  doneDays?: ISO[];
  /** Occurrences removed from a repeating item. */
  skip?: ISO[];
  steps?: Step[];
  photos?: Photo[];
  /** When to be reminded, in minutes before (before 9 in the morning if it has no hour).
      Missing: the general setting. Empty: never. */
  alerts?: number[];
  /** Shown as a pad of days left. */
  countdown?: boolean;
  /** Comes from Google's calendar: the key of the event there. The rest of the row is what was added to it here. */
  google?: string;
  /** Its last day, when it is longer than one (only Google's events). */
  until?: ISO;
  /** What Google says about it. Put in by lib/google.ts for the screen, never kept. */
  source?: { calendar: string; color?: string; where?: string; details?: string };
  order: number;
}

/** The picture itself is in src/photos.ts, under this id. */
export interface Photo {
  id: string;
  w: number;
  h: number;
}

export type ProjectStatus = 'active' | 'idea' | 'paused' | 'done';

export interface Project {
  id: string;
  title: string;
  notes?: string;
  areaId?: string;
  goalId?: string;
  status: ProjectStatus;
  due?: ISO;
  photos?: Photo[];
  order: number;
}

export interface Step {
  id: string;
  title: string;
  done: boolean;
  /** In a repeating task: the days this step was finished. */
  doneDays?: ISO[];
}

export interface Goal {
  id: string;
  title: string;
  why?: string;
  areaId?: string;
  year: number;
  /** The quarter you aim to finish in; empty means the whole year. */
  quarter?: 1 | 2 | 3 | 4;
  /** number: you count it. steps: a checklist. habit: a habit counts it for you. */
  measure: 'number' | 'steps' | 'habit';
  target?: number;
  current?: number;
  unit?: string;
  steps?: Step[];
  habitId?: string;
  order: number;
}

export interface Habit {
  id: string;
  title: string;
  areaId?: string;
  /** Weekdays it is due on, 0 = Sunday. */
  days: number[];
  /** How many times a day counts as done. */
  times: number;
  unit?: string;
  start: ISO;
  /** When to be reminded of it, HH:MM. */
  at?: string;
  archived?: boolean;
  order: number;
}

export interface Area {
  id: string;
  name: string;
  /** Index into the area palette (--a0 … --a5). */
  color: number;
}

export interface DayEntry {
  mood?: number;
  note?: string;
  photos?: Photo[];
  closed?: boolean;
}

/** Focus and look-back for a week (w:2026-12-26), month (m:2026-12) or year (y:2027). */
export interface Period {
  focus?: string;
  note?: string;
  reviewed?: boolean;
}

export interface Settings {
  theme: 'auto' | 'light' | 'dark';
  digits: 'arab' | 'latn';
  weekStart: 6 | 0 | 1;
  /** Reminders on this device. */
  remind: boolean;
  /** Minutes before an appointment. */
  lead: number;
  /** When to hear what the day holds, HH:MM; empty for never. */
  morning: string;
}

export interface Data {
  items: Item[];
  projects: Project[];
  goals: Goal[];
  habits: Habit[];
  areas: Area[];
  logs: Record<string, Record<ISO, number>>;
  days: Record<ISO, DayEntry>;
  periods: Record<string, Period>;
  settings: Settings;
  /** False until the first-run setup is finished or skipped. */
  started: boolean;
}
