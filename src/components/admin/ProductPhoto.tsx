"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { upload } from "@vercel/blob/client";
import type { ImagePreview } from "@/lib/product-image-storage";
import { describeSaving, MEDIA_MAX_BYTES, prepareImage } from "@/lib/image-prep";
import {
  addPhoto, describeChange, makeMain, movePhoto, PHOTO_MAX, photoProblem,
  removePhoto, samePhotos,
} from "@/lib/product-photos";

/**
 * The product's own photographs (owner's request, 2026-11-12; a gallery
 * since 2026-11-21).
 *
 * Two ways in, because the owner has photographs in two forms: a file on the
 * computer, and an address of a picture that is already somewhere on the web.
 * Both end as one https URL in the list, so there is one thing to store, one
 * thing to show and one thing to undo.
 *
 * THE UPLOAD IS THE SAME PATH THE BANNERS USE. The file is shrunk in the
 * browser first — a photograph off a phone is 3–8 MB and our own function
 * refuses a body over about 4.5 MB — and then goes straight to the blob
 * store. That path is already proven in production by `MediaRow`, so this
 * reuses it rather than inventing a second one that would have to be debugged
 * on its own.
 *
 * 🔴 ADDING AND REMOVING DO NOT WRITE. The list is staged here and published
 * by ONE button, so an owner who adds three photographs and drops one makes a
 * single change to the catalogue instead of four — and until they press it,
 * the shop keeps showing exactly what it showed before. An upload is the one
 * thing that cannot be staged: the file has to reach the blob store to become
 * an address at all. It lands there unreferenced, which is why the button says
 * what is still unpublished.
 *
 * BOTH SIDES ARE SHOWN, always. What the brand published and what the owner
 * chose, side by side, because „which of these is the site showing" is the
 * only question this screen has to answer and a single thumbnail cannot
 * answer it.
 */
export function ProductPhoto({
  sku,
  adminUrls,
  cataloguePreviews,
  adminPreviews,
  imageLinksError,
}: {
  sku: string;
  adminUrls: string[];
  cataloguePreviews: ImagePreview[];
  adminPreviews: ImagePreview[];
  imageLinksError: boolean;
}) {
  const router = useRouter();
  const file = useRef<HTMLInputElement>(null);
  const [saved, setSaved] = useState<string[]>(adminUrls);
  const [list, setList] = useState<string[]>(adminUrls);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [url, setUrl] = useState("");
  const previews=new Map([...cataloguePreviews,...adminPreviews].map(p=>[p.sourceUrl,p]));
  const catalogueUrl=cataloguePreviews[0]?.previewUrl??null;
  const linkedCount=[...previews.values()].filter(p=>p.storagePath).length;
  const locationLabel=(photo:ImagePreview|undefined)=>photo?.storagePath?"Supabase Storage":imageLinksError?"საცავი ვერ შემოწმდა":"გარე მისამართი";

  const pending = describeChange(saved, list);
  const dirty = !samePhotos(saved, list);

  /** Every staged change clears the last result: it is no longer the answer. */
  const stage = (next: string[]) => {
    setList(next);
    setError(null);
    setDone(null);
  };

  const addUrl = (value: string) => {
    const { list: next, error: problem } = addPhoto(list, value);
    if (problem) { setError(problem); return; }
    stage(next);
    setUrl("");
  };

  const publish = async () => {
    setError(null);
    setDone(null);
    setBusy("ქვეყნდება…");
    try {
      const res = await fetch(`/api/admin/products/${encodeURIComponent(sku)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "images.publish", urls: list }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) { setError(data.error ?? "ვერ შეინახა."); return; }
      setSaved(list);
      setDone(
        list.length === 0
          ? "გამოქვეყნდა — საიტი კატალოგის ფოტოებს აჩვენებს."
          : `გამოქვეყნდა — ${list.length} ფოტო, საიტზე უკვე ჩანს.`,
      );
      router.refresh();
    } catch {
      setError("კავშირი ვერ შედგა — სცადეთ თავიდან.");
    } finally {
      setBusy(null);
    }
  };

  /**
   * One file at a time, in the order they were chosen.
   *
   * In parallel they finish in whatever order the network decides, and the
   * list the owner gets back is not the list they picked — the first
   * photograph, the one every card uses, would be whichever upload happened
   * to be quickest.
   */
  const uploadFiles = async (chosen: File[]) => {
    setError(null);
    setDone(null);
    let next = list;
    let added = 0;

    for (const [index, raw] of chosen.entries()) {
      if (next.length >= PHOTO_MAX) {
        setError(`მაქსიმუმ ${PHOTO_MAX} ფოტო — დანარჩენი არ აიტვირთა.`);
        break;
      }
      const counter = chosen.length > 1 ? `${index + 1}/${chosen.length} · ` : "";
      setBusy(`${counter}მზადდება…`);
      const prepared = await prepareImage(raw);
      const saving = describeSaving(prepared.before, prepared.after);

      if (prepared.file.size > MEDIA_MAX_BYTES) {
        setError(
          `„${raw.name}" ${Math.round(prepared.file.size / 1024 / 1024)} MB-ია და ვერ ` +
            `შემცირდა (ზღვარი ${Math.round(MEDIA_MAX_BYTES / 1024 / 1024)} MB).`,
        );
        break;
      }

      try {
        setBusy(`${counter}იტვირთება 0% · ${saving}`);
        const ext = prepared.file.type.split("/")[1]?.replace("jpeg", "jpg") || "jpg";
        const blob = await upload(`media/product.${sku}.${ext}`, prepared.file, {
          access: "public",
          handleUploadUrl: "/api/admin/media/upload",
          clientPayload: `product.${sku}`,
          contentType: prepared.file.type,
          onUploadProgress: ({ percentage }) =>
            setBusy(`${counter}იტვირთება ${Math.round(percentage)}% · ${saving}`),
        });
        const step = addPhoto(next, blob.url);
        if (step.error) { setError(step.error); break; }
        next = step.list;
        added += 1;
        setList(next);
      } catch {
        setError("ატვირთვა ვერ მოხერხდა — სცადეთ თავიდან, ან ჩასვით ფოტოს მისამართი.");
        break;
      }
    }

    setBusy(null);
    if (file.current) file.current.value = "";
    if (added > 0) setDone(null);
  };

  return (
    <section className="ad-editor-section">
      <p className="text-[13px] font-semibold">ფოტო</p>
      <p className="mt-1 text-[11px] font-light leading-4 text-black/55">
        ხელით დამატებული ფოტოები პირველი ჩანს — საიტზე, სიაში და ბარათზე.
        პირველი ფოტო მთავარია. კატალოგის ფოტოები არ იშლება: ისინი გალერეაში
        რჩება, უკან.
      </p>

      <p className="mt-2 text-[12px] font-medium">Supabase Storage: {linkedCount} / {previews.size} ფოტო{imageLinksError ? " — მონაცემები ვერ შემოწმდა" : ""}</p>
      <div className="mt-3 grid gap-4 sm:grid-cols-[220px_1fr]">
        <figure className="m-0">
          <figcaption className="mb-1 text-[11px] font-medium">
            კატალოგის ფოტო
            <span className="ml-1 font-light text-black/55">— არ იცვლება</span>
          </figcaption>
          {catalogueUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element -- admin preview
               of an arbitrary URL; the storefront's loader is for catalogue hosts */
            <img
              src={catalogueUrl}
              alt="კატალოგის ფოტო"
              className="h-[150px] w-full border border-line bg-surface object-contain"
            />
          ) : (
            <p className="flex h-[150px] items-center justify-center border border-line bg-surface text-[12px] font-light text-black/55">
              ფოტო არ არის
            </p>
          )}
          {catalogueUrl && <p className="mt-1 text-[11px] text-black/60">{locationLabel(cataloguePreviews[0])}</p>}
        </figure>

        <div>
          <p className="mb-1 text-[11px] font-medium">
            ხელით დაყენებული{" "}
            <span className="font-light text-black/55">
              {list.length > 0
                ? `— ${list.length} ფოტო, პირველი მთავარია`
                : "— ჯერ არ არის"}
            </span>
          </p>

          {list.length === 0 ? (
            <p className="flex h-[150px] items-center justify-center border border-line bg-surface text-[12px] font-light text-black/55">
              დაამატეთ ფოტო ქვემოთ
            </p>
          ) : (
            <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-3">
              {list.map((photo, i) => (
                <li key={photo} className="border border-line p-2">
                  <div className="relative">
                    {/* eslint-disable-next-line @next/next/no-img-element -- see above */}
                    <img
                      src={previews.get(photo)?.previewUrl ?? photo}
                      alt={`ხელით დაყენებული ფოტო ${i + 1}`}
                      className="h-[110px] w-full bg-surface object-contain"
                    />
                    <span
                      className={
                        "absolute left-0 top-0 px-1.5 py-0.5 text-[10px] font-medium " +
                        (i === 0 ? "bg-black text-white" : "bg-white text-black/70")
                      }
                    >
                      {i === 0 ? "მთავარი" : i + 1}
                    </span>
                  </div>
                  <p className="mt-1 text-[10px] text-black/60">{locationLabel(previews.get(photo))}</p>
                  <div className="mt-2 flex items-center justify-between gap-1">
                    <span className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => stage(movePhoto(list, i, -1))}
                        disabled={busy !== null || i === 0}
                        aria-label="წინ გადატანა"
                        title="წინ გადატანა"
                        className="h-8 w-8 border border-line-strong text-[12px] disabled:opacity-30"
                      >
                        ←
                      </button>
                      <button
                        type="button"
                        onClick={() => stage(movePhoto(list, i, 1))}
                        disabled={busy !== null || i === list.length - 1}
                        aria-label="უკან გადატანა"
                        title="უკან გადატანა"
                        className="h-8 w-8 border border-line-strong text-[12px] disabled:opacity-30"
                      >
                        →
                      </button>
                    </span>
                    <button
                      type="button"
                      onClick={() => stage(removePhoto(list, i))}
                      disabled={busy !== null}
                      className="h-7 px-2 text-[11px] font-light text-sale underline underline-offset-2"
                    >
                      წაშლა
                    </button>
                  </div>
                  {i > 0 && (
                    <button
                      type="button"
                      onClick={() => stage(makeMain(list, i))}
                      disabled={busy !== null}
                      className="mt-1 w-full text-[11px] font-light text-black/60 underline underline-offset-2"
                    >
                      მთავარად დაყენება
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {cataloguePreviews.length > 0 && (
        <div className="mt-4 border-t border-line pt-3">
          <p className="text-[12px] font-medium">კატალოგის გალერეა — {cataloguePreviews.length} ფოტო</p>
          <ul className="mt-2 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-4">
            {cataloguePreviews.map((p,i)=>(
              <li key={p.sourceUrl} className="min-w-0 border border-line p-2">
                {/* eslint-disable-next-line @next/next/no-img-element -- admin preview */}
                <img src={p.previewUrl} alt={`კატალოგის ფოტო ${i+1}`} loading="lazy" className="h-[110px] w-full bg-surface object-contain"/>
                <p className="mt-1 text-[10px] text-black/60">{locationLabel(p)}</p>
                {p.storagePath && <p className="break-all text-[10px] text-black/55">{p.storagePath}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* ----------------------------------------------------------- adding */}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <label className="text-[12px]">
          <span className="mr-2 font-medium">ფაილების ატვირთვა:</span>
          <input
            ref={file}
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,image/avif"
            disabled={busy !== null || list.length >= PHOTO_MAX}
            onChange={(e) => {
              const chosen = Array.from(e.target.files ?? []);
              if (chosen.length > 0) void uploadFiles(chosen);
            }}
            className="text-[12px]"
          />
        </label>
        <span className="text-[11px] font-light text-black/55">
          რამდენიმე ფაილის ერთად მონიშვნა შეიძლება · მაქსიმუმ {PHOTO_MAX}
        </span>
      </div>

      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="block flex-1">
          <span className="mb-1 block text-[11px] font-medium">ან ფოტოს მისამართი (https)</span>
          <input
            value={url}
            onChange={(e) => { setUrl(e.target.value); setError(null); }}
            onKeyDown={(e) => {
              if (e.key === "Enter") { e.preventDefault(); addUrl(url); }
            }}
            placeholder="https://…"
            disabled={busy !== null}
            className="h-8 w-full border border-line-strong px-2 text-[12px] outline-none focus:border-black"
          />
        </label>
        <button
          type="button"
          onClick={() => addUrl(url)}
          disabled={busy !== null || photoProblem(url) !== null}
          className="ad-button ad-button-secondary"
        >
          დამატება
        </button>
      </div>

      {/* ------------------------------------------------------- publishing */}
      <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line pt-3">
        <button
          type="button"
          onClick={() => void publish()}
          disabled={busy !== null || !dirty}
          className="ad-button ad-button-primary"
        >
          გამოქვეყნება
        </button>
        {dirty ? (
          <>
            <span className="text-[12px] font-light text-black/70">{pending}</span>
            <button
              type="button"
              onClick={() => stage(saved)}
              disabled={busy !== null}
              className="text-[11px] font-light text-black/60 underline underline-offset-2"
            >
              ცვლილებების გაუქმება
            </button>
          </>
        ) : (
          <span className="text-[12px] font-light text-black/55">
            შესანახი ცვლილება არ არის.
          </span>
        )}
      </div>

      {busy && <p className="mt-2 text-[12px] font-light text-black/60">{busy}</p>}
      {error && <p className="mt-2 text-[12px] text-sale">{error}</p>}
      {done && <p className="mt-2 text-[12px] font-light text-black/70">{done}</p>}
    </section>
  );
}
