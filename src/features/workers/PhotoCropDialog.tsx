import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { RotateCw, ZoomIn, ZoomOut } from "lucide-react";
import { InfoDialog } from "@/components/kova/Dialogs";
import { Notice } from "@/components/kova/Notice";
import { PhotoError } from "./photos";

/** The crop square on screen (CSS px) and the saved photo's side (px). */
const VIEW = 288;
const OUT = 512;
/** Big phone photos are shrunk first so dragging stays smooth. */
const WORK_MAX = 2048;
const MAX_ZOOM = 4;

type Source = HTMLCanvasElement;

/** Opens the picked file as a canvas (at most WORK_MAX on its longest side), upright per its EXIF. */
async function openImage(file: File): Promise<Source> {
  if (!file.type.startsWith("image/")) throw new PhotoError("Choose an image file (JPG, PNG or WebP).");
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new PhotoError("This image couldn’t be opened. Try a JPG or PNG.");
  });
  const scale = Math.min(1, WORK_MAX / Math.max(bitmap.width, bitmap.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(bitmap.width * scale));
  c.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = c.getContext("2d");
  if (!ctx) throw new PhotoError("This browser can’t prepare the photo.");
  ctx.drawImage(bitmap, 0, 0, c.width, c.height);
  bitmap.close();
  return c;
}

/** A quarter turn clockwise, for photos a phone saved sideways. */
function rotate(src: Source): Source {
  const c = document.createElement("canvas");
  c.width = src.height;
  c.height = src.width;
  const ctx = c.getContext("2d")!;
  ctx.translate(c.width, 0);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(src, 0, 0);
  return c;
}

interface View { zoom: number; x: number; y: number }

/** Where the image sits in the crop square: its size and top-left corner, in CSS px. */
function layout(src: Source, v: View) {
  const k = (VIEW / Math.min(src.width, src.height)) * v.zoom;
  const w = src.width * k;
  const h = src.height * k;
  return { k, w, h, left: VIEW / 2 + v.x - w / 2, top: VIEW / 2 + v.y - h / 2 };
}

/** Keeps the square covered: the image can't be dragged past its own edge. */
function clamp(src: Source, v: View): View {
  const zoom = Math.min(MAX_ZOOM, Math.max(1, v.zoom));
  const { w, h } = layout(src, { ...v, zoom });
  const mx = (w - VIEW) / 2;
  const my = (h - VIEW) / 2;
  return { zoom, x: Math.min(mx, Math.max(-mx, v.x)), y: Math.min(my, Math.max(-my, v.y)) };
}

/** The square inside the circle as a 512px JPEG (re-encoding also drops EXIF such as location). */
async function cropToBlob(src: Source, v: View): Promise<Blob> {
  const { k, left, top } = layout(src, v);
  const c = document.createElement("canvas");
  c.width = OUT;
  c.height = OUT;
  const ctx = c.getContext("2d");
  if (!ctx) throw new PhotoError("This browser can’t prepare the photo.");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, -left / k, -top / k, VIEW / k, VIEW / k, 0, 0, OUT, OUT);
  const blob = await new Promise<Blob | null>((resolve) => c.toBlob(resolve, "image/jpeg", 0.85));
  if (!blob) throw new PhotoError("This browser can’t prepare the photo.");
  return blob;
}

/**
 * Crop a worker's photo before it's saved: drag to move, zoom with the slider (or wheel,
 * or + and −), rotate a sideways photo. The circle shows what the avatar will show.
 */
export function PhotoCropDialog({ file, name, onCancel, onUse }: {
  file: File | null;
  name: string;
  onCancel: () => void;
  onUse: (photo: Blob) => Promise<void>;
}) {
  const [src, setSrc] = useState<Source | null>(null);
  const [view, setView] = useState<View>({ zoom: 1, x: 0, y: 0 });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);

  // Load each newly picked file.
  useEffect(() => {
    setSrc(null);
    setError(null);
    setView({ zoom: 1, x: 0, y: 0 });
    if (!file) return;
    let live = true;
    openImage(file).then((s) => { if (live) setSrc(s); }).catch((e) => { if (live) setError((e as Error).message); });
    return () => { live = false; };
  }, [file]);

  // Draw the preview whenever the image or its position changes.
  useEffect(() => {
    const c = canvas.current;
    if (!c || !src) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = VIEW * dpr;
    c.height = VIEW * dpr;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, VIEW, VIEW);
    const { w, h, left, top } = layout(src, view);
    ctx.drawImage(src, left, top, w, h);
  }, [src, view]);

  const move = (dx: number, dy: number) => src && setView((v) => clamp(src, { ...v, x: v.x + dx, y: v.y + dy }));
  // Zoom about the centre, so what's in the middle stays there.
  const zoomTo = (zoom: number) => src && setView((v) => {
    const z = Math.min(MAX_ZOOM, Math.max(1, zoom));
    return clamp(src, { zoom: z, x: (v.x * z) / v.zoom, y: (v.y * z) / v.zoom });
  });

  const onPointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  const onPointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    move(e.clientX - d.x, e.clientY - d.y);
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  const onPointerUp = () => { drag.current = null; };
  const onKeyDown = (e: KeyboardEvent<HTMLCanvasElement>) => {
    const step = e.shiftKey ? 40 : 10;
    const keys: Record<string, () => void> = {
      ArrowLeft: () => move(step, 0), ArrowRight: () => move(-step, 0),
      ArrowUp: () => move(0, step), ArrowDown: () => move(0, -step),
      "+": () => zoomTo(view.zoom + 0.2), "=": () => zoomTo(view.zoom + 0.2), "-": () => zoomTo(view.zoom - 0.2),
    };
    if (keys[e.key]) { e.preventDefault(); keys[e.key](); }
  };

  const use = async () => {
    if (!src) return;
    setBusy(true);
    setError(null);
    try {
      await onUse(await cropToBlob(src, view));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <InfoDialog open={file !== null} onOpenChange={(o) => { if (!o && !busy) onCancel(); }}
      title={`Crop photo of ${name}`}
      description="Drag to move the photo and zoom so the face fills the circle. Only what’s inside the square is saved."
      footer={<>
        <button type="button" className="k-btn k-btn-outline" disabled={busy} onClick={onCancel}>Cancel</button>
        <button type="button" className="k-btn k-btn-primary" disabled={!src || busy} onClick={() => void use()}>
          {busy ? "Saving…" : "Use photo"}
        </button>
      </>}>
      <div className="k-stack">
        {error && <Notice tone="error">{error}</Notice>}
        <div className="k-crop">
          <div className="k-crop-frame" style={{ width: VIEW, height: VIEW }}>
            {!src && !error && <p className="k-helper k-crop-loading" role="status">Opening photo…</p>}
            <canvas ref={canvas} className="k-crop-canvas" style={{ width: VIEW, height: VIEW }}
              tabIndex={src ? 0 : -1} role="img"
              aria-label="Photo to crop. Drag, or use the arrow keys to move it and + or − to zoom."
              onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
              onWheel={(e) => zoomTo(view.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1))}
              onKeyDown={onKeyDown} />
            <span className="k-crop-ring" aria-hidden="true" />
          </div>
          <div className="k-crop-controls">
            <button type="button" className="k-btn k-btn-ghost k-btn-icon" aria-label="Zoom out" disabled={!src || view.zoom <= 1}
              onClick={() => zoomTo(view.zoom - 0.25)}><ZoomOut size={18} aria-hidden="true" /></button>
            <input type="range" className="k-crop-zoom" min={1} max={MAX_ZOOM} step={0.01} value={view.zoom} disabled={!src}
              aria-label="Zoom" onChange={(e) => zoomTo(Number(e.target.value))} />
            <button type="button" className="k-btn k-btn-ghost k-btn-icon" aria-label="Zoom in" disabled={!src || view.zoom >= MAX_ZOOM}
              onClick={() => zoomTo(view.zoom + 0.25)}><ZoomIn size={18} aria-hidden="true" /></button>
            <button type="button" className="k-btn k-btn-outline" disabled={!src}
              onClick={() => { if (src) { setSrc(rotate(src)); setView({ zoom: 1, x: 0, y: 0 }); } }}>
              <RotateCw size={16} aria-hidden="true" />Rotate
            </button>
          </div>
        </div>
      </div>
    </InfoDialog>
  );
}
