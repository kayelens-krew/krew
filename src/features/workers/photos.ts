import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { friendlyError, must } from "@/lib/errors";

/** Private bucket; files are `<worker id>/<file id>.jpg` (migration 0014). */
export const PHOTO_BUCKET = "worker-photos";
const MAX_SIDE = 512;
const URL_TTL_SECONDS = 60 * 60;

function db() {
  if (!supabase) throw new Error("Supabase is not configured");
  return supabase;
}

/**
 * Shrinks a picked image to at most 512px on its longest side and re-encodes it as JPEG,
 * so a phone photo becomes ~50–100 KB. This also drops the original's EXIF data (location).
 */
export async function resizePhoto(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new PhotoError("Choose an image file (JPG, PNG or WebP).");
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new PhotoError("This image couldn’t be opened. Try a JPG or PNG.");
  });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new PhotoError("This browser can’t prepare the photo.");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
  if (!blob) throw new PhotoError("This browser can’t prepare the photo.");
  return blob;
}

/** Uploads a new photo, points the worker at it, then deletes the previous file. */
export async function uploadWorkerPhoto(workerId: string, file: File) {
  await uploadPreparedPhoto(workerId, await resizePhoto(file));
}

/** Uploads an already prepared JPEG (e.g. from the crop dialog). */
export async function uploadPreparedPhoto(workerId: string, blob: Blob) {
  const path = `${workerId}/${crypto.randomUUID()}.jpg`;
  const storage = db().storage.from(PHOTO_BUCKET);
  const up = await storage.upload(path, blob, { contentType: "image/jpeg", upsert: false });
  if (up.error) throw up.error;
  try {
    const old = must(await db().rpc("set_worker_photo", { p_worker_id: workerId, p_path: path })) as string | null;
    if (old && old !== path) await storage.remove([old]);
  } catch (e) {
    await storage.remove([path]);
    throw e;
  }
}

export async function removeWorkerPhoto(workerId: string) {
  const old = must(await db().rpc("set_worker_photo", { p_worker_id: workerId, p_path: null })) as string | null;
  if (old) await db().storage.from(PHOTO_BUCKET).remove([old]);
}

/** Short-lived links to the current photo of each worker that has one. */
export async function workerPhotoUrls(ids: string[]): Promise<Record<string, string>> {
  if (!ids.length) return {};
  const rows = must(await db().from("workers").select("id, photo_path").in("id", ids).not("photo_path", "is", null)) as
    { id: string; photo_path: string }[];
  if (!rows.length) return {};
  const signed = await db().storage.from(PHOTO_BUCKET).createSignedUrls(rows.map((r) => r.photo_path), URL_TTL_SECONDS);
  if (signed.error) throw signed.error;
  const byPath = new Map(signed.data.filter((s) => s.signedUrl).map((s) => [s.path, s.signedUrl]));
  const out: Record<string, string> = {};
  for (const r of rows) {
    const url = byPath.get(r.photo_path);
    if (url) out[r.id] = url;
  }
  return out;
}

/**
 * Photo links for the workers on screen. A failed lookup just shows initials: photos
 * are a nicety, so they never block the list. Pass `version` to refetch after a change.
 */
export function useWorkerPhotos(ids: string[], version = 0) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const key = [...ids].sort().join(",");
  useEffect(() => {
    let cancelled = false;
    workerPhotoUrls(key ? key.split(",") : [])
      .then((u) => { if (!cancelled) setUrls(u); })
      .catch(() => { if (!cancelled) setUrls({}); });
    return () => { cancelled = true; };
  }, [key, version]);
  return urls;
}

/** A problem with the picked file itself; its message is already user-facing. */
export class PhotoError extends Error {}

/** Plain message for a photo upload/remove failure (Storage errors carry no Postgres code). */
export function photoError(e: unknown): string {
  if (e instanceof PhotoError) return e.message;
  const msg = (e as { message?: string } | null)?.message ?? "";
  if (/row-level security|unauthorized|not allowed/i.test(msg)) return "You don't have permission to change this worker's photo.";
  if (/too large|maximum allowed size|exceeded/i.test(msg)) return "This photo is too large. Choose a smaller one.";
  if (/mime/i.test(msg)) return "Choose a JPG, PNG or WebP image.";
  return friendlyError(e);
}
