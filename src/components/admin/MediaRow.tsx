"use client";
/* eslint-disable @next/next/no-img-element -- existing source URLs are intentional for admin previews */

import { AdminButton, AdminAlert, AdminStatus, AdminIcon } from "./ui/primitives";
import { AdminDialog } from "./ui/interactive";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { upload } from "@vercel/blob/client";
import {
  describeSaving, MEDIA_BUDGET_BYTES, MEDIA_MAX_BYTES, prepareImage,
} from "@/lib/image-prep";

/**
 * One editorial photograph the owner may replace (§ admin).
 *
 * The current picture is shown at the size it is stored, not the size it is
 * drawn: an owner choosing a replacement needs to see what is there now, and
 * a thumbnail of a banner tells them nothing about its crop.
 */
export function MediaRow({
  slotKey,
  label,
  where,
  url,
  replaced, defaultUrl, stateKnown = true, disabled = false,
}: {
  slotKey: string;
  label: string;
  where: string;
  url: string;
  replaced: boolean;
  defaultUrl?: string;
  stateKnown?: boolean;
  disabled?: boolean;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [preview,setPreview]=useState(false);
  const [restoreConfirm,setRestoreConfirm]=useState(false);
  const [failedImage,setFailedImage]=useState<string|null>(null);
  const [saved,setSaved]=useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const send = async (body: FormData) => {
    setError(null);
    try {
      const res = await fetch("/api/admin/media", { method: "POST", body });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) { setError(data.error ?? "ვერ შეინახა."); return; }
      if (input.current) input.current.value = "";
      setSaved(true);setRestoreConfirm(false);
      router.refresh();
    } catch {
      setError("კავშირი ვერ შედგა — სცადეთ თავიდან.");
    } finally {
      setBusy(null);
    }
  };

  /** The old path: the file travels through our own function. */
  const sendThroughServer = async (file: File) => {
    const body = new FormData();
    body.set("key", slotKey);
    body.set("file", file);
    await send(body);
  };

  /**
   * Shrink in the browser, then upload straight to the store (item 3).
   *
   * The pictures being replaced weigh 70–95 KB and a photograph off a phone
   * is 3–8 MB, so the resize is not a nicety: it decides both how long the
   * owner waits and how heavy the home page is afterwards. The file then goes
   * directly to the blob store rather than through our own function, which
   * refuses a body over about 4.5 MB — the exact size a phone produces.
   *
   * If the direct path cannot start, the old route still takes the file, and
   * the owner is told that is what happened rather than left guessing.
   */
  const sendUpload = async (chosen: File) => {
    if(disabled||busy)return;
    setSaved(false);setError(null);
    setBusy("მზადდება…");
    let prepared:Awaited<ReturnType<typeof prepareImage>>;
    try{prepared=await prepareImage(chosen);}catch(e){setError(e instanceof Error?e.message:"ფოტო ვერ დამუშავდა.");setBusy(null);return;}
    // the budget is a promise to every visitor, so when a picture cannot be
    // brought under it the owner is told rather than left wondering why the
    // page is slow later
    const size = describeSaving(prepared.before, prepared.after)
      + (prepared.after > MEDIA_BUDGET_BYTES
        ? ` · ზღვარზე (${Math.round(MEDIA_BUDGET_BYTES / 1024)} KB) მძიმეა`
        : "");

    // said here, where the reason is known, rather than as a bare refusal
    // from the store: a picture that could not be shrunk is the one case
    // where the owner has to do something themselves
    if (prepared.file.size > MEDIA_MAX_BYTES) {
      setBusy(null);
      setError(
        `ფაილი ${Math.round(prepared.file.size / 1024 / 1024)} MB-ია და ვერ შემცირდა ` +
          `(ზღვარი ${Math.round(MEDIA_MAX_BYTES / 1024 / 1024)} MB). სცადეთ სხვა ფოტო.`,
      );
      return;
    }

    try {
      setBusy(`იტვირთება 0% · ${size}`);
      // with the extension, so the stored object carries its own type and the
      // store's random suffix lands before it (`<key>-Ab12.webp`)
      const ext = prepared.file.type.split("/")[1]?.replace("jpeg", "jpg") || "jpg";
      const blob = await upload(`media/${slotKey}.${ext}`, prepared.file, {
        access: "public",
        handleUploadUrl: "/api/admin/media/upload",
        clientPayload: slotKey,
        contentType: prepared.file.type,
        onUploadProgress: ({ percentage }) =>
          setBusy(`იტვირთება ${Math.round(percentage)}% · ${size}`),
      });
      setBusy("ინახება…");
      const body = new FormData();
      body.set("key", slotKey);
      body.set("url", blob.url);
      await send(body);
    } catch {
      setBusy(`ძველი გზით იტვირთება · ${size}`);
      await sendThroughServer(prepared.file);
    }
  };

  const restore = async () => {
    if(disabled||busy)return;
    setSaved(false);setBusy("ბრუნდება…");
    const body = new FormData();
    body.set("key", slotKey);
    body.set("restore", "1");
    await send(body);
  };

  const mobile=slotKey.endsWith(".mobile");
  const desktop=slotKey.endsWith(".desktop");
  return <li className="ad-media-card">
    <div className="ad-toolbar">
      <strong>{mobile?"ტელეფონი":desktop?"დიდი ეკრანი":label}</strong>
      <AdminStatus tone={!stateKnown?"warning":replaced?"info":"neutral"}>{!stateKnown?"უცნობია":replaced?"შეცვლილი":"საწყისი"}</AdminStatus>
    </div>
    <button type="button" className={`ad-media-preview${mobile?" ad-media-mobile":""}`} onClick={()=>setPreview(true)} aria-label={`ფოტოს ნახვა: ${label}`}>
      {url&&failedImage!==url?<img src={url} alt={label} loading="lazy" decoding="async" onError={()=>setFailedImage(url)}/>:<AdminIcon name="package" width={32} height={32}/>}
    </button>
    <p className="text-[13px] font-medium">{label}</p>
    <p className="ad-hint break-all">{where} · {slotKey}</p>
    <div className="ad-actions">
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/avif" className="hidden" disabled={disabled||busy!==null} onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void sendUpload(f);}}/>
      <AdminButton icon="upload" variant="primary" disabled={disabled||busy!==null} onClick={()=>input.current?.click()}>ჩანაცვლება</AdminButton>
      <AdminButton disabled={busy!==null} onClick={()=>setPreview(true)}>ნახვა</AdminButton>
      {replaced&&<AdminButton variant="ghost" icon="refresh" disabled={disabled||busy!==null} onClick={()=>{setError(null);setRestoreConfirm(true);}}>საწყისის დაბრუნება</AdminButton>}
    </div>
    {busy&&<p role="status" className="ad-hint">{busy}</p>}
    {error&&<AdminAlert tone="danger">{error}</AdminAlert>}
    {saved&&!busy&&!error&&<AdminAlert tone="success">შენახულია.</AdminAlert>}
    <AdminDialog open={preview} title={label} onDismiss={()=>setPreview(false)}>
      {preview&&<div className="grid gap-3"><img src={url} alt={label} className="ad-media-full"/>
      {replaced&&defaultUrl&&<details><summary className="cursor-pointer text-[13px] font-medium">საწყისი ფოტო</summary><img src={defaultUrl} alt="საწყისი ფოტო" loading="lazy" className="ad-media-full mt-2"/></details>}</div>}
    </AdminDialog>
    <AdminDialog open={restoreConfirm} title="საწყისი ფოტოს დაბრუნება" onDismiss={()=>setRestoreConfirm(false)} dismissDisabled={busy!==null} footer={<><AdminButton disabled={busy!==null} onClick={()=>setRestoreConfirm(false)}>გაუქმება</AdminButton><AdminButton variant="danger" disabled={disabled||busy!==null} onClick={()=>void restore()}>დაბრუნება</AdminButton></>}>
      <AdminAlert tone="warning">საიტზე დაბრუნდება საწყისი ფოტო: {label}. სხვა ფოტოები უცვლელი დარჩება.</AdminAlert>
      {restoreConfirm&&defaultUrl&&<img src={defaultUrl} alt="საწყისი ფოტო" loading="lazy" className="ad-media-full mt-3"/>}
      {error&&<AdminAlert tone="danger">{error}</AdminAlert>}
    </AdminDialog>
  </li>;
}
