import { Camera, ChevronLeft, ChevronRight, ImagePlus, Undo2, X } from 'lucide-react';
import { Fragment, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { num } from '../lib/dates';
import { takeIn, usePhoto } from '../photos';
import { useUi } from '../store';
import type { Photo } from '../types';
import { useMedia } from '../ui';

export function Picture({ photo, className }: { photo: Photo; className?: string }) {
  const { url, lost } = usePhoto(photo.id);
  if (!url) return <span className={`picture waiting ${className ?? ''}`} style={{ '--r': photo.w / photo.h } as CSSProperties}>{lost ? 'الصورة مو على هالجهاز' : 'عم توصل…'}</span>;
  return <img className={`picture ${className ?? ''}`} src={url} width={photo.w} height={photo.h} alt="" draggable={false} />;
}

const pictures = (list?: FileList | null) => [...(list ?? [])].filter((f) => f.type.startsWith('image/'));

/** The photos of one thing: pick, take, paste or drop. `children` are more things to do, in the same line as adding one. */
export function Photos({ value = [], onChange, children }: { value?: Photo[]; onChange: (photos: Photo[] | undefined) => void; children?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const pick = useRef<HTMLInputElement>(null);
  const shoot = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(0);
  const [over, setOver] = useState(false);
  const [gone, setGone] = useState<{ photo: Photo; at: number } | null>(null);
  const touch = useMedia('(pointer: coarse)');
  const now = useRef({ value, onChange });
  now.current = { value, onChange };

  const take = async (files: File[]) => {
    if (!files.length) return;
    setBusy((n) => n + files.length);
    const added = await takeIn(files);
    if (added.length) {
      const next = [...now.current.value, ...added];
      now.current.value = next; // a second batch may finish before this one is on screen
      now.current.onChange(next);
    }
    setBusy((n) => n - files.length);
  };

  useEffect(() => {
    // Only the panel on top listens; the page behind it keeps still.
    const mine = () => ref.current?.closest('dialog') === ([...document.querySelectorAll('dialog[open]')].at(-1) ?? null);
    const paste = (e: ClipboardEvent) => {
      const files = pictures(e.clipboardData?.files);
      if (!files.length || !mine() || e.clipboardData?.getData('text/plain')) return;
      e.preventDefault();
      void take(files);
    };
    const drag = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files') || !mine()) return;
      e.preventDefault(); // or the browser would leave the page for the file
      setOver(e.type === 'dragover');
      if (e.type === 'drop') void take(pictures(e.dataTransfer.files));
    };
    document.addEventListener('paste', paste);
    for (const t of ['dragover', 'dragleave', 'drop'] as const) document.addEventListener(t, drag);
    return () => {
      document.removeEventListener('paste', paste);
      for (const t of ['dragover', 'dragleave', 'drop'] as const) document.removeEventListener(t, drag);
    };
  }, []);

  const remove = (photo: Photo, at: number) => {
    const rest = value.filter((x) => x.id !== photo.id);
    onChange(rest.length ? rest : undefined);
    setGone({ photo, at });
  };
  const back = () => {
    if (gone) onChange(value.toSpliced(gone.at, 0, gone.photo));
    setGone(null);
  };
  // The way back stands where the photo stood: a message at the foot of the page cannot be tapped from inside a panel.
  const undo = <button key="undo" className="shot add-shot" onClick={back}><Undo2 aria-hidden />رجّعها</button>;

  return (
    <div className={`photos ${over ? 'over' : ''}`} data-n={value.length} ref={ref}>
      {value.map((p, i) => (
        <Fragment key={p.id}>
        {gone?.at === i && undo}
        <div className="shot">
          <button aria-label={`افتح الصورة ${num(i + 1)}`} onClick={() => useUi.setState({ viewer: { photos: value, at: i } })}><Picture photo={p} /></button>
          <button className="shot-x" aria-label={`شيل الصورة ${num(i + 1)}`} onClick={() => remove(p, i)}><X /></button>
        </div>
        </Fragment>
      ))}
      {gone && gone.at >= value.length && undo}
      {busy > 0 && <span className="shot busy" role="status">عم تجهز…</span>}
      <div className="photo-tools">
      <button className="shot add-shot" onClick={() => pick.current?.click()}><ImagePlus aria-hidden />صورة</button>
      {touch && <button className="shot add-shot" onClick={() => shoot.current?.click()}><Camera aria-hidden />صوّر</button>}
      {children}
      </div>
      <input ref={pick} type="file" accept="image/*" multiple hidden onChange={(e) => { void take(pictures(e.target.files)); e.target.value = ''; }} />
      <input ref={shoot} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { void take(pictures(e.target.files)); e.target.value = ''; }} />
      {!touch && !value.length && <p className="muted">أو الصقها هون Ctrl V، أو اسحبها لهالنافذة.</p>}
    </div>
  );
}

/** The first photo, small, at the end of a row. */
export function Thumb({ photos }: { photos: Photo[] }) {
  return (
    <button className="thumb" aria-label={`الصور: ${num(photos.length)}`} onClick={() => useUi.setState({ viewer: { photos, at: 0 } })}>
      <Picture photo={photos[0]} />{photos.length > 1 && <b>{num(photos.length)}</b>}
    </button>
  );
}

/** Photos over the whole screen. Swipe between them; tap to look closer. */
export function Viewer() {
  const open = useUi((s) => s.viewer);
  const ref = useRef<HTMLDialogElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const [close, setClose] = useState(-1);
  const go = (i: number, behavior: ScrollBehavior = 'smooth') => strip.current?.children[i]?.scrollIntoView({ inline: 'center', block: 'nearest', behavior });
  useEffect(() => {
    if (!open) return;
    if (!ref.current?.open) ref.current?.showModal();
    setAt(open.at);
    setClose(-1);
    go(open.at, 'instant');
  }, [open]);
  if (!open) return null;
  const { photos } = open;
  const shut = () => useUi.setState({ viewer: null });
  return (
    <dialog
      ref={ref} className="viewer" aria-label="الصور" onCancel={shut}
      onKeyDown={(e) => { const step = e.key === 'ArrowLeft' ? 1 : e.key === 'ArrowRight' ? -1 : 0; if (step) { e.preventDefault(); go(Math.min(photos.length - 1, Math.max(0, at + step))); } }}
    >
      <div
        className="strip" ref={strip}
        onScroll={(e) => { const w = e.currentTarget.clientWidth; const i = Math.round(Math.abs(e.currentTarget.scrollLeft) / w); if (i !== at) { setAt(i); setClose(-1); } }}
      >
        {photos.map((p, i) => (
          <div key={p.id} className={`slide ${close === i ? 'near' : ''}`} onClick={(e) => { if (e.target === e.currentTarget) shut(); else setClose(close === i ? -1 : i); }}>
            <Picture photo={p} />
          </div>
        ))}
      </div>
      <button className="icon-btn shut" autoFocus onClick={shut} aria-label="سكّر"><X /></button>
      {photos.length > 1 && (
        <div className="viewer-nav">
          <button className="icon-btn" disabled={at === 0} onClick={() => go(at - 1)} aria-label="الصورة السابقة"><ChevronRight /></button>
          <span>{num(at + 1)} من {num(photos.length)}</span>
          <button className="icon-btn" disabled={at === photos.length - 1} onClick={() => go(at + 1)} aria-label="الصورة الجاية"><ChevronLeft /></button>
        </div>
      )}
    </dialog>
  );
}
