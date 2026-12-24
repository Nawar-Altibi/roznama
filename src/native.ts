/** Whether this is the Android app, not a browser. The app puts its bridge in before the page runs. */
export const onPhone: boolean =
  (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.() ?? false;
