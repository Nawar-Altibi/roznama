import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithCredential, signInWithPopup, signOut as authSignOut } from 'firebase/auth';
import { Bytes, connectFirestoreEmulator, deleteDoc, doc, getFirestore, onSnapshot, runTransaction, serverTimestamp, type Timestamp } from 'firebase/firestore';
import { accountError, useAccount } from './account';
import { EMULATOR, firebaseConfig } from './firebase-config';
import { alarms } from './lib/remind';
import { adopt, eq, merge, pack, shared, unpack, type Shared } from './lib/sync';
import { box } from './lib/box';
import { photoIds } from './lib/plan';
import { askPhone, complete, forgetFeed, takeFromAccount } from './google';
import { onPhone } from './native';
import { forgetPhotos, sweep, type Kept } from './photos';
import { emptyData, parseData, snapshot, useStore } from './store';

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
auth.languageCode = 'ar';
if (EMULATOR) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9199', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8185);
}
const google = new GoogleAuthProvider();
google.setCustomParameters({ prompt: 'select_account' });

const PAUSE = 2000; // let a burst of taps settle into one write
const RETRY = 60_000;
/* shortcut: one compressed document per person, and Firestore stops at 1 MiB. That is years of
   planning (lib/sync.test.ts measures it); past it, move each year to its own document. */
const LIMIT = 1_000_000;

const fail = (code: string) => Object.assign(new Error(code), { code });
const saveRef = (uid: string) => doc(db, 'users', uid);

let timer: ReturnType<typeof setTimeout> | undefined;
let running: Promise<boolean> | null = null;
let closing = false; // signing out: nothing may write any more
let entering = false;
let seen = ''; // the revision this tab last read or wrote

async function read(d: Record<string, unknown>): Promise<Shared> {
  if (d.v !== 1) throw fail('newer');
  const data = await unpack((d.data as Bytes).toUint8Array()).then(parseData, () => null);
  if (!data) throw fail('unreadable'); // never write over something we could not read
  return shared(data);
}

/** Joins this device with the account. Resolves to whether the account already had a planner. */
export function sync(): Promise<boolean> {
  clearTimeout(timer);
  timer = undefined;
  running ??= run().then((found) => { void sendPhotos().catch(() => {}); return found; }).finally(() => { running = null; });
  return running;
}

/* ---------- photos, each its own document beside the planner ---------- */

const photoRef = (uid: string, id: string) => doc(db, 'users', uid, 'photos', id);
const sent = new Set<string>();
let sending: Promise<void> | null = null;
let swept = false;

/** Takes up every photo that is only on this device. Rejects if one could not go. */
function sendPhotos(): Promise<void> {
  sending ??= send().finally(() => { sending = null; });
  return sending;
}

async function send() {
  const uid = auth.currentUser?.uid;
  if (!uid || uid !== useStore.getState().owner) return;
  const waiting = () => [...photoIds(useStore.getState())].filter((id) => !sent.has(id));
  try {
    for (let left = waiting(); left.length; left = waiting()) { // looked at again each time: more may be added meanwhile
      const id = left[0];
      const kept = await box.get<Kept>('photos', id);
      if (kept && !kept.up) {
        useAccount.setState({ photosLeft: left.length });
        const data = Bytes.fromUint8Array(new Uint8Array(await kept.blob.arrayBuffer()));
        // A transaction, because a plain write waits for ever when the connection is gone.
        await runTransaction(db, async (tx) => { tx.set(photoRef(uid, id), { type: kept.blob.type, data, updatedAt: serverTimestamp() }); });
        await box.set('photos', id, { ...kept, up: true } satisfies Kept);
      }
      sent.add(id);
    }
    useAccount.setState({ photosLeft: 0 });
  } catch (e) {
    clearTimeout(timer);
    timer = setTimeout(quietly, RETRY);
    throw e;
  }
  if (!swept) {
    swept = true;
    void sweep((id) => deleteDoc(photoRef(uid, id))).catch(() => {});
  }
}

/** Calls back once with the photo, now or whenever the device that has it sends it. */
export function watchPhoto(id: string, got: (blob: Blob) => void): () => void {
  let stop = () => {};
  let on = true;
  void auth.authStateReady().then(() => {
    const uid = auth.currentUser?.uid;
    if (!on || !uid) return;
    stop = onSnapshot(photoRef(uid, id), (d) => {
      if (!d.exists()) return;
      stop();
      got(new Blob([(d.data().data as Bytes).toUint8Array() as Uint8Array<ArrayBuffer>], { type: String(d.data().type) }));
    }, () => {});
  });
  return () => { on = false; stop(); };
}

async function run(): Promise<boolean> {
  const user = auth.currentUser;
  const linked = useStore.getState().owner;
  if (!user || closing || (linked && linked !== user.uid)) return false;
  try {
    if (!navigator.onLine) throw fail('offline');
    useAccount.setState({ sync: 'busy' });
    const { mine, next, rev, found } = await runTransaction(db, async (tx) => {
      const { base } = useStore.getState();
      const mine = shared(snapshot());
      const doc = await tx.get(saveRef(user.uid));
      const theirs = doc.exists() ? await read(doc.data()) : null;
      const next = !theirs ? mine : base ? merge(JSON.parse(base) as Shared, mine, theirs) : adopt(shared(emptyData()), mine, theirs);
      let rev = doc.data()?.rev as string;
      if (!theirs || !eq(next, theirs)) {
        const bytes = await pack(next);
        if (bytes.length > LIMIT) throw fail('full');
        rev = crypto.randomUUID();
        // The reminders go along, worked out: a phone reads them with the app closed.
        const ring = await pack(alarms(complete(next), new Date()));
        tx.set(saveRef(user.uid), { v: 1, rev, data: Bytes.fromUint8Array(bytes), alarms: Bytes.fromUint8Array(ring), updatedAt: serverTimestamp() });
      }
      return { mine, next, rev, found: !!theirs };
    });
    if (closing || auth.currentUser?.uid !== user.uid) return false;
    seen = rev;
    // Whatever was tapped while this was on its way is joined in, and goes up next.
    const now = shared(snapshot());
    const joined = eq(now, mine) ? next : merge(mine, now, next);
    useStore.getState().link(user.uid, JSON.stringify(next), eq(joined, now) ? null : joined);
    useAccount.setState({ sync: 'idle', problem: null, syncedAt: Date.now() });
    return found;
  } catch (e) {
    const code = (e as { code?: string }).code ?? '';
    const offline = !navigator.onLine || /offline|unavailable|deadline-exceeded/.test(code);
    useAccount.setState({ sync: offline ? 'offline' : 'error', problem: offline ? null : accountError(e) });
    clearTimeout(timer);
    timer = setTimeout(quietly, RETRY);
    throw e;
  }
}

const quietly = () => void sync().catch(() => {}); // the state is on screen, and it tries again by itself

const unsaved = () => {
  const { owner, base } = useStore.getState();
  return !!owner && owner === auth.currentUser?.uid && (!base || !eq(shared(snapshot()), JSON.parse(base)));
};

const PARTS = ['items', 'projects', 'goals', 'habits', 'areas', 'logs', 'days', 'periods', 'settings', 'started'] as const;
useStore.subscribe((now, before) => {
  if (!now.owner || now.owner !== auth.currentUser?.uid || PARTS.every((k) => now[k] === before[k])) return;
  clearTimeout(timer);
  timer = setTimeout(() => { timer = undefined; if (unsaved()) quietly(); }, PAUSE);
});

window.addEventListener('online', quietly);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden || unsaved()) quietly(); // coming back, or leaving with something unsaved
});

/** Hears about changes from the other devices as they happen. */
let stop = () => {};
let stopFeed = () => {};
function listen() {
  stop();
  stopFeed();
  const uid = auth.currentUser?.uid;
  if (!uid || !useStore.getState().owner) return;
  stop = onSnapshot(saveRef(uid), (d) => {
    if (d.metadata.fromCache || d.metadata.hasPendingWrites || running) return;
    if (d.exists() && d.data().rev !== seen) quietly();
  }, () => {}); // a lost listener only means changes arrive when the app is opened again
  stopFeed = onSnapshot(doc(db, 'users', uid, 'feeds', 'google'), (d) => {
    if (!d.exists() || d.data().v !== 1) return;
    const { data, updatedAt } = d.data() as { data: Bytes; updatedAt: Timestamp | null };
    void unpack(data.toUint8Array()).then((raw) => { if (auth.currentUser?.uid === uid && !closing) takeFromAccount(raw, updatedAt?.toMillis() ?? Date.now()); }, () => {});
  }, () => {});
}

function showUser() {
  const user = auth.currentUser;
  useAccount.setState({ ready: true, user: user && { uid: user.uid, email: user.email ?? '' }, ...(user ? {} : { sync: 'idle', problem: null, syncedAt: null, photosLeft: 0 }) });
}

onAuthStateChanged(auth, (user) => {
  if (entering) return; // signIn() shows the account once it is settled whose it is
  showUser();
  listen();
  if (user && useStore.getState().owner) quietly();
});

/** Google's window in a browser; the phone's own account picker in the app. */
async function enter() {
  if (!onPhone) return signInWithPopup(auth, google);
  const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
  const { credential } = await FirebaseAuthentication.signInWithGoogle(); // also signs in the Android side, for RefreshWorker
  return signInWithCredential(auth, GoogleAuthProvider.credential(credential?.idToken));
}

async function leave() {
  if (onPhone) await (await import('@capacitor-firebase/authentication')).FirebaseAuthentication.signOut();
  await authSignOut(auth);
}

/** Opens Google's window, then joins this device with the account. */
export async function signIn(): Promise<{ found: boolean }> {
  entering = true;
  try {
    const { user } = await enter();
    const { owner } = useStore.getState();
    if (owner && owner !== user.uid) {
      await leave();
      throw fail('other-account');
    }
    try {
      return { found: await sync() };
    } catch (e) {
      if (!owner) await leave(); // never half in: an account that did not link is not signed in
      throw e;
    }
  } finally {
    entering = false;
    showUser();
    listen();
    if (onPhone) void askPhone(); // the calendar goes up to the account that has just come in
  }
}

/** Saves the last changes, then leaves this device empty. */
export async function signOut(): Promise<void> {
  if (running) await running.catch(() => {});
  if (unsaved()) await sync();
  await sendPhotos();
  closing = true;
  try {
    clearTimeout(timer);
    stop();
    stopFeed();
    await leave();
    useStore.getState().unlink();
    sent.clear();
    await forgetPhotos();
    await forgetFeed();
  } finally {
    closing = false;
  }
}
