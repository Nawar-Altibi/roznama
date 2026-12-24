import { useEffect } from 'react';
import { alarms, type Alarm } from './lib/remind';
import { eq, shared } from './lib/sync';
import { complete, useFeed } from './google';
import { onPhone } from './native';
import { snapshot, useStore } from './store';

/* Hand over the module, never the plugin: a promise that resolves to a plugin asks Android for a method called «then». */
const phone = () => import('./phone');

/* ---------- the Android app: the phone keeps the list and rings by itself ---------- */

async function send(extra: Alarm[] = []) {
  const { owner, base, settings, started } = useStore.getState();
  const on = settings.remind && started;
  const data = snapshot();
  await (await phone()).Phone.setAlarms({
    alarms: on ? [...extra, ...alarms(complete(data), new Date())] : extra,
    follow: on && !!owner && !!base && eq(shared(data), JSON.parse(base)),
  });
}

/** A reminder five seconds from now, to see that this phone lets them through. */
export const tryOne = () => send([{ id: 'try', at: Date.now() + 5000, title: 'هيك بيوصلك التذكير', body: 'فيك تسكّر روزنامة، وبيضل يوصلك.' }]);

function keepPhone() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const now = () => { clearTimeout(timer); timer = undefined; void send(); };
  const soon = () => { clearTimeout(timer); timer = setTimeout(now, 400); };
  const seen = () => { if (!document.hidden || timer) now(); }; // back again, or leaving with a change still waiting
  now();
  const stop = useStore.subscribe(soon);
  const stopFeed = useFeed.subscribe((s, was) => { if (s.feed !== was.feed) soon(); });
  document.addEventListener('visibilitychange', seen);
  return () => { stop(); stopFeed(); clearTimeout(timer); document.removeEventListener('visibilitychange', seen); };
}

/** Once, when there is something to be reminded of: Android asks, and a yes turns them on. */
async function askOnce() {
  const KEY = 'roznama-asked';
  if (localStorage.getItem(KEY)) return;
  localStorage.setItem(KEY, '1');
  if ((await (await phone()).Phone.askToNotify()).allowed) useStore.getState().setSettings({ remind: true });
}

/* ---------- a browser: only while a tab is open ---------- */

function keepTab() {
  if (!('Notification' in window)) return;
  const KEY = 'roznama-told'; // shared, so a reload or a second tab does not tell it twice
  const check = async () => {
    const now = Date.now();
    const told = Math.min(Math.max(Number(localStorage.getItem(KEY)) || 0, now - 10 * 60_000), now);
    localStorage.setItem(KEY, String(now));
    for (const a of alarms(complete(snapshot()), new Date(told), 1)) {
      if (a.at > now) break;
      const reg = await navigator.serviceWorker?.getRegistration();
      const about = { body: a.body, tag: a.id, icon: 'icon-192.png' };
      if (reg) await reg.showNotification(a.title, about);
      else new Notification(a.title, about);
    }
  };
  void check();
  const t = setInterval(() => void check(), 20_000);
  return () => clearInterval(t);
}

export function useReminders() {
  const on = useStore((s) => s.settings.remind);
  const started = useStore((s) => s.started);
  useEffect(() => { if (onPhone) return keepPhone(); }, []);
  useEffect(() => { if (onPhone && started) void askOnce(); }, [started]);
  useEffect(() => { if (!onPhone && on) return keepTab(); }, [on]);
}
