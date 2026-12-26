import { useEffect, useState } from 'react';
import { loadCloud } from './account';
import { box } from './lib/box';
import { photoIds } from './lib/plan';
import { books } from './books';
import { notes } from './notes';
import { podcasts } from './podcasts';
import { toast, useStore } from './store';
import type { Photo } from './types';

/* Photos stay out of the planner's own record: each is kept on the device by id, and goes up as a document of its own (src/cloud.ts). */

export interface Kept {
  blob: Blob;
  /** It is in the account too. */
  up?: boolean;
  /** Since when nothing points at it. */
  loose?: number;
}

const SIDE = 1600; // enough to read a photographed page
const BYTES = 700_000; // a Firestore document stops at 1 MiB
const DAY = 86_400_000;

const toBlob = (c: HTMLCanvasElement, type: string, quality: number) => new Promise<Blob | null>((done) => { c.toBlob(done, type, quality); });

async function shrink(file: Blob): Promise<Photo & { blob: Blob }> {
  const img = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    let side = SIDE;
    for (let quality = 0.82; ; quality = Math.max(0.5, quality - 0.12)) {
      const k = Math.min(1, side / Math.max(img.width, img.height));
      canvas.width = Math.max(1, Math.round(img.width * k));
      canvas.height = Math.max(1, Math.round(img.height * k));
      const g = canvas.getContext('2d')!;
      g.fillStyle = '#fff'; // see-through pictures were drawn for a white page
      g.fillRect(0, 0, canvas.width, canvas.height);
      g.drawImage(img, 0, 0, canvas.width, canvas.height);
      let blob = await toBlob(canvas, 'image/webp', quality);
      if (blob?.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg', quality); // Safari writes no webp
      if (!blob) throw new Error('empty');
      if (blob.size <= BYTES) return { id: crypto.randomUUID(), w: canvas.width, h: canvas.height, blob };
      if (quality <= 0.6) side *= 0.8;
    }
  } finally {
    img.close();
  }
}

/** Makes the pictures small and keeps them. What could not be opened is left out, and said. */
export async function takeIn(files: File[]): Promise<Photo[]> {
  const out: Photo[] = [];
  for (const file of files) {
    let small: Awaited<ReturnType<typeof shrink>>;
    try {
      small = await shrink(file);
    } catch {
      toast('ما قدرنا نفتح هالصورة. جرّبها JPG أو PNG.');
      continue;
    }
    const { blob, ...photo } = small;
    try {
      await box.set('photos', photo.id, { blob } satisfies Kept);
    } catch {
      toast('ما انحفظت الصورة، ما ضل مساحة على هالجهاز.');
      break;
    }
    out.push(photo);
  }
  return out;
}

const urls = new Map<string, string>();
const urlOf = (id: string, blob: Blob) => {
  if (!urls.has(id)) urls.set(id, URL.createObjectURL(blob));
  return urls.get(id)!;
};

/** An address for an <img>. Null while it is on its way; `lost` when this device has no way to it. */
export function usePhoto(id: string): { url: string | null; lost: boolean } {
  const [state, set] = useState({ id, url: urls.get(id) ?? null, lost: false });
  const owner = useStore((s) => s.owner);
  useEffect(() => {
    let on = true;
    let stop = () => {};
    const show = (blob: Blob) => { if (on) set({ id, url: urlOf(id, blob), lost: false }); };
    const known = urls.get(id);
    if (known) { set({ id, url: known, lost: false }); return; }
    void (async () => {
      const kept = await box.get<Kept>('photos', id).catch(() => undefined);
      if (kept) { show(kept.blob); return; }
      if (!owner) { if (on) set({ id, url: null, lost: true }); return; }
      const cloud = await loadCloud().catch(() => null);
      if (!cloud || !on) return;
      // The other device may still be sending it, so wait for it to turn up.
      stop = cloud.watchPhoto(id, (blob) => {
        void box.set('photos', id, { blob, up: true } satisfies Kept).catch(() => {});
        show(blob);
      });
    })();
    return () => { on = false; stop(); };
  }, [id, owner]);
  return state.id === id ? state : { url: urls.get(id) ?? null, lost: false };
}

/** Every photo something still points at: in the planner, the notes, the books or the podcasts. */
export const usedPhotos = (): Set<string> => new Set([
  ...photoIds(useStore.getState()),
  ...notes.use.getState().notes.flatMap((n) => n.photos ?? []).map((p) => p.id),
  ...books.use.getState().books.flatMap((b) => [...(b.photos ?? []), ...(b.cover ? [b.cover] : [])]).map((p) => p.id),
  ...podcasts.use.getState().shows.flatMap((s) => (s.cover ? [s.cover.id] : [])),
]);

/** Deletes photos nothing has pointed at for a month: long enough for an undo or an old backup to want them back.
    Each device clears what it holds itself, so one that no device kept is never found. That costs only space. */
export async function sweep(removeFromAccount?: (id: string) => Promise<void>) {
  await Promise.all([notes.ready, books.ready, podcasts.ready]); // before they are in, their photos would look unused
  const used = usedPhotos();
  for (const id of await box.keys('photos')) {
    const kept = await box.get<Kept>('photos', id);
    if (!kept) continue;
    if (used.has(id)) { if (kept.loose) await box.set('photos', id, { ...kept, loose: undefined }); continue; }
    if (!kept.loose) { await box.set('photos', id, { ...kept, loose: Date.now() }); continue; }
    if (Date.now() - kept.loose < 30 * DAY) continue;
    if (kept.up) { if (!removeFromAccount) continue; await removeFromAccount(id); }
    await box.del('photos', id);
  }
}

/** Signing out leaves nothing behind. */
export async function forgetPhotos() {
  for (const url of urls.values()) URL.revokeObjectURL(url);
  urls.clear();
  await box.clear('photos');
}
