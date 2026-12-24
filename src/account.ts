import { create } from 'zustand';
import { useStore } from './store';

/** What the screens need to know about the account. The Firebase code itself loads only when it is used. */
export interface Account {
  /** False until Firebase has said who is signed in. */
  ready: boolean;
  user: { uid: string; email: string } | null;
  sync: 'idle' | 'busy' | 'offline' | 'error';
  /** Why the last try failed, when it is not just the connection. */
  problem: string | null;
  syncedAt: number | null;
  /** Photos that have not reached the account yet. */
  photosLeft: number;
}
export const useAccount = create<Account>(() => ({ ready: false, user: null, sync: 'idle', problem: null, syncedAt: null, photosLeft: 0 }));

type Cloud = typeof import('./cloud');
let cloud: Promise<Cloud> | null = null;

/** Call early wherever a sign-in button shows: Safari opens Google's window only straight from a tap. */
export function loadCloud(): Promise<Cloud> {
  cloud ??= import('./cloud').catch((e) => {
    cloud = null; // offline on the first try; allow another
    throw e;
  });
  return cloud;
}

/** On launch: only a device that is already linked to an account loads it. */
export function startCloud() {
  if (!useStore.getState().owner) return;
  loadCloud().catch(() => {
    useAccount.setState({ sync: 'offline' });
    window.addEventListener('online', startCloud, { once: true });
  });
}

/** null when the person simply changed their mind. */
export function accountError(e: unknown): string | null {
  const code = (e as { code?: string })?.code ?? '';
  if (/popup-closed-by-user|cancelled-popup-request|user-cancelled|SIGN_IN_CANCELED/i.test(code)) return null;
  if (code === 'other-account') return 'هالجهاز مربوط بحساب تاني. فوت بنفس الحساب يلي كنت فايت فيه.';
  if (code === 'newer') return 'حسابك محفوظ بنسخة أحدث من روزنامة. سكّرها وافتحها من جديد لتتحدّث.';
  if (code === 'unreadable') return 'النسخة المحفوظة بحسابك ما انقرت، فما لمسناها. بياناتك على هالجهاز سليمة.';
  if (code === 'full') return 'بياناتك صارت أكبر من يلي بيوسعه الحساب. على هالجهاز كل شي محفوظ.';
  if (code === 'auth/unauthorized-domain') return 'الدخول بحساب Google شغّال بس من الرابط المنشور: roznama-planner.web.app';
  if (/CREDENTIAL_NOT_AVAILABLE/i.test(code)) return 'ما لقينا حساب Google على هالموبايل. ضيف حسابك من إعدادات الموبايل وجرّب مرة تانية.';
  if (code === 'auth/popup-blocked') return 'المتصفح منع نافذة Google. اسمح بالنوافذ المنبثقة لهالموقع وجرّب مرة تانية.';
  if (/network-request-failed|unavailable|deadline-exceeded|offline/.test(code) || !navigator.onLine) return 'ما في اتصال بالإنترنت. جرّب لما يرجع.';
  if (/not-supported|storage-unsupported/.test(code)) return 'هالمتصفح ما بيدعم الدخول. افتح روزنامة بـ Chrome أو Safari.';
  return 'ما قدرنا نوصل لحسابك هلق. جرّب بعد شوي، وبياناتك على هالجهاز محفوظة.';
}
