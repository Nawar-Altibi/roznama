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
  /** High priority: what matters most that day. */
  star?: boolean;
  /** The two lower priorities. Read both through rankOf() in lib/plan.ts. */
  priority?: 2 | 3;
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
  /** A goal for one month of that year, 1 to 12. */
  month?: number;
  /** tick: done or not. number: you count it. steps: a checklist. habit: a habit counts it for you. */
  measure: 'tick' | 'number' | 'steps' | 'habit';
  done?: boolean;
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
  /** Things to do about this side of life, or not to forget. */
  steps?: Step[];
  notes?: string;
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
  /** How the tasks page is laid out. Missing: by time. */
  tasksBy?: 'rank';
  /** Reminders on this device. */
  remind: boolean;
  /** Minutes before an appointment. */
  lead: number;
  /** When to hear what the day holds, HH:MM; empty for never. */
  morning: string;
  /** Sections this person does not use: out of the menus and out of today's page. What is in them stays. */
  hidden?: Partial<Record<SectionKey, true>>;
}

/** All but today, which is always there. src/sections.ts says what each one is. */
export type SectionKey = 'week' | 'month' | 'year' | 'countdowns' | 'tasks' | 'projects' | 'goals' | 'areas' | 'habits' | 'books' | 'podcasts' | 'notes';

/** Something written down to come back to. Kept apart from the planner: src/notes.ts. */
export interface Note {
  id: string;
  title?: string;
  text: string;
  /** A checklist under the words. */
  steps?: Step[];
  photos?: Photo[];
  /** Its own colour, an index into the areas' palette. Missing: the colour of its group. */
  color?: number;
  groupId?: string;
  /** Stays on top. */
  pin?: boolean;
  /** When it was last written in, in ms. */
  edited: number;
  /** The day it was thrown away. It can be taken back for a month. */
  gone?: ISO;
  order: number;
}

export interface NoteGroup {
  id: string;
  name: string;
  /** Index into the same palette as the areas. */
  color: number;
  order: number;
}

export interface Notes {
  notes: Note[];
  groups: NoteGroup[];
}

/** A line worth keeping from a book. */
export interface Line {
  id: string;
  text: string;
  page?: number;
}

/** A book being read, waiting its turn, finished, or put aside. Kept apart from the planner: src/books.ts. */
export interface Book {
  id: string;
  title: string;
  author?: string;
  pages?: number;
  cover?: Photo;
  /** Its spine on the shelf, and its cover when it has no picture: an index into the areas' palette. */
  color: number;
  state: 'now' | 'next' | 'done' | 'left';
  /** The page it was already on when it was added. */
  begin?: number;
  /** The page reached by the end of each day it was read. */
  log: Record<ISO, number>;
  finished?: ISO;
  /** 1 to 5. */
  stars?: number;
  thoughts?: string;
  lines?: Line[];
  photos?: Photo[];
  /** The day it was thrown away. It can be taken back for a month. */
  gone?: ISO;
  order: number;
}

export interface Books {
  books: Book[];
  /** How many books each year is meant to have. */
  aims: Record<string, number>;
}

/** A podcast. One from a catalogue carries its number there in its id, so two devices that add it add the same one. */
export interface Show {
  id: string;
  title: string;
  by?: string;
  cover?: Photo;
  /** Where its picture can be had, until it is here. */
  art?: string;
  /** Its cassette when it has no picture: an index into the areas' palette. */
  color: number;
  /** Its new episodes are not told of. */
  quiet?: boolean;
  /** The day it was thrown away, and its episodes with it. */
  gone?: ISO;
  order: number;
}

/** Something said in an episode, and the minute it is at. */
export interface Moment {
  id: string;
  text: string;
  at?: number;
}

/** An episode heard, being heard, or waiting its turn. Kept apart from the planner: src/podcasts.ts. */
export interface Episode {
  id: string;
  title: string;
  showId?: string;
  /** How long it is. */
  minutes?: number;
  state: 'now' | 'next' | 'done';
  /** The minute reached by the end of each day it was listened to. */
  log: Record<ISO, number>;
  /** The day it was finished. Missing in a finished one: some time ago. */
  heard?: ISO;
  link?: string;
  /** 1 to 5. */
  stars?: number;
  thoughts?: string;
  lines?: Moment[];
  gone?: ISO;
  order: number;
}

export interface Podcasts {
  shows: Show[];
  episodes: Episode[];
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
