// web/components/admin/PhotoManager.tsx
// Upload, describe, reorder and remove photos for a room, a menu item or the gallery.
// Drop photos anywhere on the box, or click it. They upload straight away, several at once if you like.
// Big phone photos are made smaller in the browser first, so uploads are quick on mobile data.
"use client";
/* eslint-disable @next/next/no-img-element */
import { useRef, useState } from "react";
import type { Photo } from "@/types/api";
import { attachPhoto, deletePhoto, reorderPhotos, updatePhotoAlt, uploadFile, type PhotoTarget } from "@/lib/admin-api";
import { errorMessage } from "@/lib/use-load";
import { ConfirmDialog } from "./ConfirmDialog";
import { Button, ErrorBox, inputClass, Spinner } from "./ui";

const MAX_BYTES = 5 * 1024 * 1024; // same limit as the API
const MAX_SIDE = 1600;             // same size the API keeps
const ALLOWED = ["image/jpeg", "image/png", "image/webp"];

type Props = {
  photos: Photo[];
  target: PhotoTarget;
  name: string;              // what the photos show, e.g. "Type I": the first description, which staff can improve
  single?: boolean;          // menu items have one photo only
  onChanged: () => void;     // ask the screen to reload
};

// Makes a photo at most 1600 px on its longest side. If the browser can't, the original is used.
async function shrink(file: File): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size <= 1024 * 1024) { bitmap.close(); return file; }
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.fillStyle = "#fff"; // JPEG has no transparency
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.85));
    return blob && blob.size < file.size ? new File([blob], "photo.jpg", { type: "image/jpeg" }) : file;
  } catch { return file; }
}

export function PhotoManager({ photos, target, name, single, onChanged }: Props) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [over, setOver] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [order, setOrder] = useState<Photo[]>(photos);
  const [dragId, setDragId] = useState<number | null>(null);
  const [toDelete, setToDelete] = useState<Photo | null>(null);
  const [broken, setBroken] = useState<number[]>([]); // photos whose file can't be loaded

  // Keep local order in step when the screen reloads the photos.
  const [lastPhotos, setLastPhotos] = useState(photos);
  if (photos !== lastPhotos) { setLastPhotos(photos); setOrder(photos); }

  async function add(list: FileList | null) {
    const files = [...(list ?? [])].slice(0, single ? 1 : 20);
    if (!files.length || progress) return;
    const problems: string[] = [];
    setErrors([]);
    for (const [i, original] of files.entries()) {
      setProgress({ done: i, total: files.length });
      if (!ALLOWED.includes(original.type)) { problems.push(`${original.name}: please choose a JPEG, PNG or WebP photo.`); continue; }
      const file = await shrink(original);
      if (file.size > MAX_BYTES) { problems.push(`${original.name}: bigger than 5 MB.`); continue; }
      try {
        const up = await uploadFile(file);           // step 1: upload the file
        await attachPhoto(up.url, name, target);     // step 2: attach the URL
      } catch (e) { problems.push(`${original.name}: ${errorMessage(e)}`); }
    }
    setErrors(problems);
    setProgress(null);
    if (fileInput.current) fileInput.current.value = "";
    onChanged();
  }

  async function saveOrder(next: Photo[]) {
    setOrder(next);
    try { await reorderPhotos(next.map((p) => p.id)); } catch (e) { setErrors([errorMessage(e)]); onChanged(); }
  }

  function move(index: number, by: number) {
    const next = [...order];
    const [p] = next.splice(index, 1);
    next.splice(index + by, 0, p);
    saveOrder(next);
  }

  function dropOn(targetId: number) {
    if (dragId === null || dragId === targetId) return;
    const next = [...order];
    const to = next.findIndex((p) => p.id === targetId);
    const [p] = next.splice(next.findIndex((x) => x.id === dragId), 1);
    next.splice(to, 0, p);
    setDragId(null);
    saveOrder(next);
  }

  async function saveAlt(photo: Photo, newAlt: string) {
    if (newAlt.trim() === photo.alt) return;
    if (!newAlt.trim()) return setErrors(["A photo description can't be empty."]);
    try { await updatePhotoAlt(photo.id, newAlt.trim()); onChanged(); } catch (e) { setErrors([errorMessage(e)]); }
  }

  // Dragging a photo card reorders; dragging files from the computer uploads.
  const hasFiles = (e: React.DragEvent) => e.dataTransfer.types.includes("Files");

  return (
    <div className="space-y-4"
      onDragOver={(e) => { if (hasFiles(e)) { e.preventDefault(); setOver(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); }}
      onDrop={(e) => { if (hasFiles(e)) { e.preventDefault(); setOver(false); add(e.dataTransfer.files); } }}>
      {errors.length > 0 && <ErrorBox message={errors.join(" ")} />}

      <button type="button" disabled={!!progress} onClick={() => fileInput.current?.click()}
        className={`flex min-h-36 w-full flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed p-4 text-center transition ${over ? "border-[#B9942C] bg-amber-50" : "border-stone-300 bg-stone-50 hover:border-[#B9942C]"}`}>
        {progress ? (
          <span className="flex items-center gap-2 font-medium"><Spinner /> Uploading{progress.total > 1 ? ` ${progress.done + 1} of ${progress.total}` : ""}…</span>
        ) : (
          <>
            <span className="font-medium text-[#3E160C]">{single ? (order.length ? "Drop a new photo here to replace this one" : "Drop a photo here") : "Drop photos here"}</span>
            <span className="text-sm text-stone-600">or click to choose {single ? "one" : "them"} from this device</span>
          </>
        )}
      </button>
      <input ref={fileInput} type="file" accept={ALLOWED.join(",")} multiple={!single} className="hidden" aria-label="Choose photos" onChange={(e) => add(e.target.files)} />

      {order.length > 0 && (
        <ul className={single ? "" : "grid gap-3 sm:grid-cols-2"}>
          {order.map((p, i) => (
            <li key={p.id} draggable={!single} onDragStart={() => setDragId(p.id)} onDragEnd={() => setDragId(null)}
              onDragOver={(e) => { if (dragId !== null) e.preventDefault(); }}
              onDrop={(e) => { if (dragId !== null) { e.preventDefault(); dropOn(p.id); } }}
              className={`overflow-hidden rounded-xl border border-stone-200 bg-white ${dragId === p.id ? "opacity-50" : ""}`}>
              <div className={`relative aspect-[3/2] bg-stone-100 ${single ? "" : "cursor-grab"}`}>
                {broken.includes(p.id)
                  ? <p className="flex h-full items-center justify-center p-4 text-center text-sm text-red-800">This photo can&apos;t be loaded. If it stays like this, remove it and upload it again.</p>
                  : <img src={p.url} alt={p.alt} draggable={false} onError={() => setBroken((b) => (b.includes(p.id) ? b : [...b, p.id]))} className="h-full w-full object-cover" />}
                {!single && i === 0 && <span className="absolute left-2 top-2 rounded-full bg-[#3E160C] px-2 py-0.5 text-xs font-medium text-white">Main photo</span>}
              </div>
              <div className="space-y-2 p-2">
                <input className={`${inputClass} text-sm`} defaultValue={p.alt} aria-label="Describe this photo" title="Describe the photo, for blind visitors and Google" onBlur={(e) => saveAlt(p, e.target.value)} />
                <span className="flex flex-wrap gap-1">
                  {!single && (
                    <>
                      <Button variant="secondary" onClick={() => move(i, -1)} disabled={i === 0} label="Move earlier">←</Button>
                      <Button variant="secondary" onClick={() => move(i, 1)} disabled={i === order.length - 1} label="Move later">→</Button>
                    </>
                  )}
                  <Button variant="secondary" onClick={() => setToDelete(p)}>Remove</Button>
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}

      {toDelete && (
        <ConfirmDialog title="Remove this photo?" text="It will disappear from the website." confirmLabel="Remove photo" danger
          onClose={() => setToDelete(null)}
          onConfirm={async () => {
            try { await deletePhoto(toDelete.id); onChanged(); } catch (e) { setErrors([errorMessage(e)]); }
            setToDelete(null);
          }} />
      )}
    </div>
  );
}
