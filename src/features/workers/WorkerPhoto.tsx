import { useRef, useState } from "react";
import { Camera, Trash2 } from "lucide-react";
import { WorkerAvatar } from "@/components/kova/WorkerAvatar";

import { PhotoCropDialog } from "./PhotoCropDialog";
import { photoError, removeWorkerPhoto, uploadPreparedPhoto, useWorkerPhotos } from "./photos";

/**
 * The worker's photo on their profile; people who can edit the worker can change it.
 * A picked photo opens the crop dialog first; nothing is uploaded until Use photo.
 */
export function WorkerPhoto({ worker, editable, onChanged, onError }: {
  worker: { id: string; full_name: string };
  editable: boolean;
  onChanged: (message: string) => Promise<void> | void;
  onError: (message: string) => void;
}) {
  const [version, setVersion] = useState(0);
  const [removing, setRemoving] = useState(false);
  const [picked, setPicked] = useState<File | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const urls = useWorkerPhotos([worker.id], version);
  const url = urls[worker.id];

  const clearInput = () => { if (input.current) input.current.value = ""; };

  const remove = async () => {
    setRemoving(true);
    try { await removeWorkerPhoto(worker.id); setVersion((v) => v + 1); await onChanged("Photo removed."); }
    catch (e) { onError(photoError(e)); }
    finally { setRemoving(false); }
  };

  return (
    <div className="k-worker-photo">
      <WorkerAvatar name={worker.full_name} url={url} size={96} label={url ? `Photo of ${worker.full_name}` : undefined} />
      {editable && (
        <div className="k-toolbar-row k-print-hide">
          <input ref={input} id={`photo-${worker.id}`} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp"
            disabled={removing || picked !== null}
            onChange={(e) => { const file = e.target.files?.[0]; if (file) setPicked(file); }} />
          <label htmlFor={`photo-${worker.id}`} className="k-btn k-btn-outline" aria-disabled={removing}>
            <Camera size={16} aria-hidden="true" />
            {url ? "Change photo" : "Add photo"}
          </label>
          {url && (
            <button type="button" className="k-btn k-btn-ghost" disabled={removing} onClick={() => void remove()}>
              <Trash2 size={16} aria-hidden="true" />{removing ? "Removing…" : "Remove photo"}
            </button>
          )}
        </div>
      )}
      <PhotoCropDialog file={picked} name={worker.full_name}
        onCancel={() => { setPicked(null); clearInput(); }}
        onUse={async (photo) => {
          // Errors stay in the dialog, so the person can try again without picking the file again.
          try { await uploadPreparedPhoto(worker.id, photo); }
          catch (e) { throw new Error(photoError(e)); }
          const message = url ? "Photo changed." : "Photo added.";
          setPicked(null);
          clearInput();
          setVersion((v) => v + 1);
          await onChanged(message);
        }} />
    </div>
  );
}
