import type { FirebaseOptions } from 'firebase/app';

export const EMULATOR = import.meta.env.MODE === 'emulator';

/** Not secrets: these only name the project. What each person may touch is decided by firestore.rules. */
const LIVE: FirebaseOptions = {
  projectId: 'roznama-planner',
  appId: '1:117126395948:web:72d1e0e5e141c1fad43989',
  apiKey: 'AIzaSyA7LmGao5EKiBhtDuUWIWEkAWX5XH8WiCQ',
  authDomain: 'roznama-planner.firebaseapp.com',
};

export const firebaseConfig: FirebaseOptions = EMULATOR ? { projectId: 'demo-roznama', apiKey: 'demo', authDomain: 'localhost', appId: 'demo' } : LIVE;
