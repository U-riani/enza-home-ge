"use client";

import { useState } from "react";
import { NOTE_HEADER, NOTE_TEXT, TEMPLATES, type TemplateKind } from "@/lib/import/templates";

/**
 * „Download the Excel sample" — one button per import screen (owner's
 * request, 2026-11-21), plus the column list it is built from.
 *
 * 🔴 THE FILE IS BUILT ON THE SERVER, AND NOT IN `public/`. A checked-in
 * `.xlsx` is what this project already had for the Product Master, and
 * nothing tied its headers to the parser — a renamed column would have left
 * the staff filling in a sheet the importer no longer reads, with no test
 * able to notice, because nothing reads a binary. `/api/admin/templates`
 * builds it from `templates.ts`, the module whose headers are asserted
 * against the real parsers at load time, so the sample cannot disagree with
 * what will read it.
 *
 * 🔴 AND THE FIRST VERSION OF THIS WAS WRONG. It wrote the workbook here, in
 * the browser, from a CDN copy of SheetJS, and fell back to a CSV when the
 * CDN was blocked — breaking the owner's rule of 2026-11-14 that everything
 * leaving this panel is an Excel file. `tests/export-excel.sh` is the test
 * that said so.
 *
 * A fetch rather than a plain link, for the reason `ExportButton` gives: a
 * link to a route that refuses navigates the owner away from the screen to a
 * page containing an error sentence, and the import they were in the middle
 * of is gone.
 */

export function TemplateDownload({ kind, modern = false }: { kind: TemplateKind; modern?: boolean }) {
  const template = TEMPLATES[kind];
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const download = async (family = false) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/templates?kind=${encodeURIComponent(kind)}${family?"&layout=family":""}`);
      if (!res.ok) {
        setError((await res.text()) || "ნიმუში ვერ ჩამოიტვირთა.");
        return;
      }
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = kind==="product-master"?(family?"product-master-family.xlsx":"product-master.xlsx"):template.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      // the object URL holds the whole file in memory until it is released
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      setError("კავშირი ვერ შედგა — სცადეთ თავიდან.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={modern?"ad-card":"border border-line bg-surface p-4"}>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={()=>void download()}
          disabled={busy}
          className={modern?"ad-button ad-button-secondary":"eh-btn eh-btn--outlined !h-9 !px-4 !text-[12px] disabled:opacity-50"}
        >
          {busy ? "მზადდება…" : "Excel ნიმუშის ჩამოტვირთვა"}
        </button>
        {kind==="product-master"&&<button type="button" disabled={busy} onClick={()=>void download(true)} className="ad-button ad-button-ghost">3 ფურცლიანი შაბლონი</button>}
        <button
          type="button"
          aria-expanded={shown}
          onClick={() => setShown((v) => !v)}
          className={modern?"ad-button ad-button-ghost":"text-[12px] font-light underline underline-offset-4"}
        >
          {shown ? "დეტალების დამალვა" : kind==="product-master"?"შაბლონის სტრუქტურა":`სვეტები (${template.columns.length})`}
        </button>
      </div>

      {kind==="product-master"&&<p className="mt-2 text-[12px] leading-5 text-black/70">ლოკალურ გარემოში ჩამოიტვირთება მზა სატესტო ფაილი (FORTUNA და SUPREME PEDIC), რეალური ERP კომპონენტებით და დამალული TEST- ვარიანტებით. მისი პირდაპირ ატვირთვა შეიძლება; დადასტურებამდე გადაამოწმეთ პრევიუ. განმეორებით ატვირთვა იმავე სატესტო კოდებს განაახლებს. სხვა გარემოში EXAMPLE- ნიმუშები მხოლოდ მაგალითებია.</p>}
      {(!modern||shown)&&<div><p className="mt-2 text-[12px] font-light leading-5 text-black/70">{template.hint}</p>
      {kind==="product-master"?<p className="mt-1 text-[12px] font-light leading-5 text-black/70">მარტივი შაბლონი: თითო ERP კომპონენტზე ერთი სტრიქონი; ერთი გასაყიდი ვარიანტის კომპონენტებს ერთი კომერციული შტრიხკოდი აქვთ. სხვადასხვა ზომა/ფერი — სხვადასხვა კომერციული შტრიხკოდი და ერთი ვარიანტის ჯგუფი. ERP კომპონენტი უნდა არსებობდეს ERP-ში.</p>:<p className="mt-1 text-[12px] font-light leading-5 text-black/70">
        ფაილში პირველი სტრიქონი სათაურებია, მეორე — <strong className="font-medium text-black">შევსებული
        მაგალითი</strong>. მაგალითის იდენტიფიკატორი „{template.columns[0].sample}“-ია და
        იმპორტი მას გამორიცხავს, ანუ შემთხვევით ვერ აიტვირთება — მაგრამ რეალურ
        ატვირთვამდე მაინც ჩაანაცვლეთ ან წაშალეთ.
      </p>}
      </div>}
      {error && <p className="mt-2 text-[12px] text-sale">{error}</p>}

      {shown && kind==="product-master" && <div className="mt-3 space-y-2 text-[12px]"><p><strong>Products:</strong> variant group, name, საერთო აღწერა, კატეგორია, SEO.</p><p><strong>Variants:</strong> barcode, variant group, artic, grouping code, ფერი, ზომა, ხილვადობა.</p><p><strong>Components:</strong> barcode (ვარიანტის), component barcode (ERP), required quantity.</p></div>}
      {shown && kind!=="product-master" && (
        <table className="mt-3 w-full border-collapse text-[12px]">
          <thead>
            <tr className="border-y border-line text-left">
              <th className="py-1 pr-3 font-medium">სვეტი</th>
              <th className="py-1 pr-3 font-medium">მაგალითი</th>
              <th className="py-1 font-medium">შენიშვნა</th>
            </tr>
          </thead>
          <tbody>
            {template.columns.map((c) => (
              <tr key={c.header} className="border-b border-line align-top">
                <td className="py-1 pr-3 font-medium">{c.header}</td>
                <td className="py-1 pr-3 text-black/70">{c.sample}</td>
                <td className="py-1 text-black/60">{c.note ?? "არჩევითი"}</td>
              </tr>
            ))}
            <tr className="align-top">
              <td className="py-1 pr-3 font-medium">{NOTE_HEADER}</td>
              <td className="py-1 pr-3 text-black/70">{NOTE_TEXT}</td>
              <td className="py-1 text-black/60">იმპორტი ამ სვეტს არ კითხულობს</td>
            </tr>
          </tbody>
        </table>
      )}
    </div>
  );
}
