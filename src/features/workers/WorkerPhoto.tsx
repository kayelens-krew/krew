import { useRef, useState } from "react";
import { Camera, Trash2 } from "lucide-react";
import { WorkerAvatar } from "@/components/kova/WorkerAvatar";

import { photoError, removeWorkerPhoto, uploadWorkerPhoto, useWorkerPhotos } from "./photos";

/** The worker's photo on their profile; people who can edit the worker can change it. */
export function WorkerPhoto({ worker, editable, onChanged, onError }: {
  worker: { id: string; full_name: string };
  editable: boolean;
  onChanged: (message: string) => Promise<void> | void;
  onError: (message: string) => void;
}) {
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState<"upload" | "remove" | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const urls = useWorkerPhotos([worker.id], version);
  const url = urls[worker.id];

  const run = async (kind: "upload" | "remove", work: () => Promise<void>, message: string) => {
    setBusy(kind);
    try { await work(); setVersion((v) => v + 1); await onChanged(message); }
    catch (e) { onError(photoError(e)); }
    finally { setBusy(null); if (input.current) input.current.value = ""; }
  };

  return (
    <div className="k-worker-photo">
      <WorkerAvatar name={worker.full_name} url={url} size={96} label={url ? `Photo of ${worker.full_name}` : undefined} />
      {editable && (
        <div className="k-toolbar-row k-print-hide">
          <input ref={input} id={`photo-${worker.id}`} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp"
            disabled={busy !== null}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void run("upload", () => uploadWorkerPhoto(worker.id, file), url ? "Photo changed." : "Photo added.");
            }} />
          <label htmlFor={`photo-${worker.id}`} className="k-btn k-btn-outline" aria-disabled={busy !== null}>
            <Camera size={16} aria-hidden="true" />
            {busy === "upload" ? "Uploading…" : url ? "Change photo" : "Add photo"}
          </label>
          {url && (
            <button type="button" className="k-btn k-btn-ghost" disabled={busy !== null}
              onClick={() => void run("remove", () => removeWorkerPhoto(worker.id), "Photo removed.")}>
              <Trash2 size={16} aria-hidden="true" />{busy === "remove" ? "Removing…" : "Remove photo"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
