import { registerPlugin } from '@capacitor/core';
import type { Alarm } from './lib/remind';

export interface PhoneStatus {
  /** Notifications are allowed. */
  allowed: boolean;
  /** The battery saver leaves the app alone. */
  unrestricted: boolean;
}

/** The Android side: android/app/src/main/java/com/nawaraltibi/roznama/PhonePlugin.java. Loaded only there. */
export const Phone = registerPlugin<{
  setAlarms(o: { alarms: Alarm[]; follow: boolean }): Promise<void>;
  status(): Promise<PhoneStatus>;
  askToNotify(): Promise<PhoneStatus>;
  notifySettings(): Promise<PhoneStatus>;
  askUnrestricted(): Promise<PhoneStatus>;
  saveFile(o: { name: string; text: string }): Promise<{ saved: boolean }>;
}>('Phone');
