import { registerPlugin } from '@capacitor/core';
import type { Alarm } from './lib/remind';

export interface PhoneStatus {
  /** Notifications are allowed. */
  allowed: boolean;
  /** The battery saver leaves the app alone. */
  unrestricted: boolean;
}

/** Google's calendar on this phone. Every method about it answers with all of this. */
export interface PhoneCalendar {
  /** Android lets us read the calendar. */
  allowed: boolean;
  on: boolean;
  calendars: { id: string; name: string; color: string; on: boolean }[];
  /** The events, as JSON for readFeed; only while it is on. */
  feed?: string;
}

/** The Android side: android/app/src/main/java/com/nawaraltibi/roznama/PhonePlugin.java. Loaded only there. */
export const Phone = registerPlugin<{
  setAlarms(o: { alarms: Alarm[]; follow: boolean }): Promise<void>;
  status(): Promise<PhoneStatus>;
  askToNotify(): Promise<PhoneStatus>;
  notifySettings(): Promise<PhoneStatus>;
  askUnrestricted(): Promise<PhoneStatus>;
  calendar(): Promise<PhoneCalendar>;
  calendarOn(): Promise<PhoneCalendar>;
  calendarOff(): Promise<PhoneCalendar>;
  calendarPick(o: { id: string; on: boolean }): Promise<PhoneCalendar>;
  appSettings(): Promise<PhoneCalendar>;
  saveFile(o: { name: string; text: string }): Promise<{ saved: boolean }>;
}>('Phone');
