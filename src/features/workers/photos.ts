import { useEffect, useState } from "react";
import { db } from "@/lib/supabase";
import { friendlyError, must } from "@/lib/errors";

/** Private bucket; files are `<worker id>/<file id>.jpg` (migration 0014). */
export const PHOTO_BUCKET = "worker-photos";
const URL_TTL_SECONDS = 60 * 60;

/**
 * Uploads a prepared 512px JPEG from PhotoCropDialog (re-encoding there also drops the
 * original's EXIF data, such as location), points the worker at it, then deletes the
 * previous file.
 */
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
