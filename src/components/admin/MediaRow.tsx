"use client";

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
  replaced,
}: {
  slotKey: string;
  label: string;
  where: string;
  url: string;
  replaced: boolean;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const send = async (body: FormData) => {
    setError(null);
    try {
      const res = await fetch("/api/admin/media", { method: "POST", body });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) { setError(data.error ?? "ვერ შეინახა."); return; }
      if (input.current) input.current.value = "";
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
    setError(null);
    setBusy("მზადდება…");
    const prepared = await prepareImage(chosen);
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
    setBusy("ბრუნდება…");
    const body = new FormData();
    body.set("key", slotKey);
    body.set("restore", "1");
    await send(body);
  };

  return (
    <li className="flex flex-wrap items-start gap-4 px-4 py-4">
      {/* eslint-disable-next-line @next/next/no-img-element -- admin preview of
          an arbitrary URL; the storefront's loader is for catalogue hosts */}
      <img
        src={url}
        alt={label}
        className="h-[72px] w-[128px] shrink-0 border border-line bg-surface object-cover"
      />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium">
          {label}
          {replaced && (
            <span className="ml-2 bg-surface px-2 py-[2px] text-[10px] font-light text-black/60">
              შეცვლილია
            </span>
          )}
        </p>
        <p className="text-[11px] font-light text-black/55">{where} · {slotKey}</p>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif"
            disabled={busy !== null}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void sendUpload(f);
            }}
            className="text-[12px]"
          />
          {replaced && (
            <button
              onClick={() => void restore()}
              disabled={busy !== null}
              className="text-[12px] font-light underline underline-offset-2 text-black/60"
            >
              საწყისის დაბრუნება
            </button>
          )}
          {busy && <span className="text-[12px] font-light text-black/60">{busy}</span>}
          {error && <span className="text-[12px] text-sale">{error}</span>}
        </div>
      </div>
    </li>
  );
}
