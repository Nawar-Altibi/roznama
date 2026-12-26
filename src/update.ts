const HOUR = 3_600_000;
const JUST_OPENED = 8000;

/**
 * A new version is fetched while the last one is on screen, and used to wait for the app to be closed and opened
 * again. On a phone that can be days. So the page changes to it by itself: right after opening, or when the app is
 * put away, and never over something being written.
 */
export function keepFresh() {
  const sw = navigator.serviceWorker as ServiceWorkerContainer | undefined;
  if (!sw?.controller) return; // the first visit has nothing older on screen
  let waiting = false;
  let touched = false;
  let looked = Date.now();
  addEventListener('pointerdown', () => { touched = true; }, { once: true, capture: true });
  const busy = () => !!document.querySelector('dialog[open]') || !!document.activeElement?.matches('input, textarea, select');
  const change = () => { if (waiting && !busy()) location.reload(); };
  sw.addEventListener('controllerchange', () => {
    waiting = true;
    if (document.hidden || (!touched && performance.now() < JUST_OPENED)) change();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) change();
    else if (Date.now() - looked > HOUR) { // an app left open never asks by itself
      looked = Date.now();
      void sw.getRegistration().then((r) => r?.update()).catch(() => {});
    }
  });
}
