/* What is too big for localStorage: photos, and the last copy of Google's calendar. Two IndexedDB tables, nothing more. */

type Table = 'photos' | 'copies';
let db: Promise<IDBDatabase> | null = null;

const open = () =>
  (db ??= new Promise<IDBDatabase>((done, fail) => {
    const r = indexedDB.open('roznama', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('photos'); r.result.createObjectStore('copies'); };
    r.onsuccess = () => done(r.result);
    r.onerror = () => { db = null; fail(r.error); };
  }));

async function run<T>(table: Table, mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const tx = (await open()).transaction(table, mode);
  const r = f(tx.objectStore(table));
  return new Promise((done, fail) => {
    tx.oncomplete = () => done(r.result);
    tx.onabort = tx.onerror = () => fail(tx.error ?? r.error);
  });
}

export const box = {
  get: <T>(t: Table, k: string) => run<T | undefined>(t, 'readonly', (s) => s.get(k)),
  set: (t: Table, k: string, v: unknown) => run(t, 'readwrite', (s) => s.put(v, k)),
  del: (t: Table, k: string) => run(t, 'readwrite', (s) => s.delete(k)),
  keys: (t: Table) => run(t, 'readonly', (s) => s.getAllKeys()) as Promise<string[]>,
  clear: (t: Table) => run(t, 'readwrite', (s) => s.clear()),
};
