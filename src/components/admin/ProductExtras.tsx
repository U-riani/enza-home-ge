"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export type Colour = { id: string; name_ka: string; hex: string };
export type Category = {
  id: string;
  slug: string;
  label_ka: string;
  parent_id: string | null;
};

/**
 * Colours and additional categories — rows, not fields (owner's item 2).
 *
 * These need no override mechanism: `product_colors` and
 * `product_extra_categories` are written by nobody except this screen, so a
 * row added here is already safe from every importer. The ERP cannot help —
 * its `color` column holds exactly one value across 3,685 products — so hand
 * editing is the only way colours will ever exist.
 */
export function ProductExtras({
  sku,
  colours,
  categories,
  extra,
  homeCategoryId,
  importCategoryId,
  subSlugs,
  movedByHand,
}: {
  sku: string;
  colours: Colour[];
  categories: Category[];
  extra: string[];
  /** where the product is NOW — the hand decision if there is one */
  homeCategoryId: string | null;
  /** where the spreadsheet last put it */
  importCategoryId: string | null;
  subSlugs: string[];
  movedByHand: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [hex, setHex] = useState("#000000");
  const [pick, setPick] = useState("");
  const [home, setHome] = useState(homeCategoryId ?? "");
  const [subs, setSubs] = useState<string[]>(subSlugs);

  const send = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/products/${encodeURIComponent(sku)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) { setError(data.error ?? "ვერ შეინახა."); return; }
      setName(""); setPick("");
      router.refresh();
    } catch {
      setError("კავშირი ვერ შედგა — სცადეთ თავიდან.");
    } finally {
      setBusy(false);
    }
  };

  const current = categories.find((c) => c.id === homeCategoryId);
  const imported = categories.find((c) => c.id === importCategoryId);
  const tops = categories.filter((c) => c.parent_id === null);
  const under = categories.filter((c) => c.parent_id === home);
  const addable = categories.filter((c) => c.id !== homeCategoryId && !extra.includes(c.id));

  /**
   * Where a category actually sits, and which page a membership puts the
   * product on.
   *
   * 🔴 ELEVEN LABELS IN THIS CATALOGUE ARE DUPLICATES. „პუფი (poufs)" exists
   * under „მისაღები" AND under „სკამი"; so do სარკე, კონსოლი, ყავის მაგიდა,
   * წიგნის თარო and six more. This list printed the label and the slug alone,
   * so the two entries were indistinguishable — the owner could pick one and
   * only discover which page they had chosen by going to look at the shop.
   *
   * The page is shown rather than described, because that is the question
   * being asked: „where will this product turn up".
   */
  const place = (c: Category) => {
    const parent = c.parent_id ? categories.find((x) => x.id === c.parent_id) : null;
    if (!c.parent_id) return { label: c.label_ka, page: `/products/${c.slug}` };
    // a parent that is not in the list cannot be named, and guessing at the
    // page would be worse than saying so
    if (!parent) return { label: c.label_ka, page: null };
    return { label: `${parent.label_ka} › ${c.label_ka}`, page: `/products/${parent.slug}/${c.slug}` };
  };
  const sorted = [...addable].sort((a, b) => place(a).label.localeCompare(place(b).label, "ka"));
  const changed = home !== (homeCategoryId ?? "")
    || subs.join("|") !== subSlugs.join("|");

  /** Moving to another category drops subcategories that do not exist there. */
  const chooseHome = (id: string) => {
    setHome(id);
    const keep = new Set(categories.filter((c) => c.parent_id === id).map((c) => c.slug));
    setSubs((list) => list.filter((x) => keep.has(x)));
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="border border-line p-4">
        <p className="text-[13px] font-semibold">ფერები</p>
        <p className="mt-1 text-[11px] font-light leading-4 text-black/55">
          ERP-ს ფერები არ აქვს — 3 685 პროდუქტზე ერთადერთი ჩანაწერია. ანუ ფერი
          მხოლოდ აქედან ჩნდება და იმპორტი მას ვერ შეეხება.
        </p>

        <ul className="mt-3 space-y-2">
          {colours.length === 0 && (
            <li className="text-[12px] font-light text-black/55">ფერი ჯერ არ არის.</li>
          )}
          {colours.map((c) => (
            <li key={c.id} className="flex items-center gap-3 text-[12px]">
              <span
                className="h-5 w-5 shrink-0 rounded-full border border-line-strong"
                style={{ backgroundColor: c.hex }}
              />
              <span className="flex-1">{c.name_ka}</span>
              <span className="font-light text-black/55">{c.hex}</span>
              <button
                onClick={() => void send({ action: "colour.remove", id: c.id })}
                disabled={busy}
                className="text-[11px] font-light underline underline-offset-2 text-black/60"
              >
                წაშლა
              </button>
            </li>
          ))}
        </ul>

        <div className="mt-4 flex flex-wrap items-end gap-2">
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium">სახელი</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="ლურჯი"
              className="h-8 w-36 border border-line-strong px-2 text-[12px] outline-none focus:border-black"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium">ფერი</span>
            <input
              type="color"
              value={hex}
              onChange={(e) => setHex(e.target.value)}
              className="h-8 w-14 border border-line-strong"
            />
          </label>
          <button
            onClick={() => void send({ action: "colour.add", name, hex })}
            disabled={busy || name.trim().length < 2}
            className="eh-btn eh-btn--outlined !h-8 !px-3 !text-[11px]"
          >
            დამატება
          </button>
        </div>
      </section>

      <section className="border border-line p-4">
        <p className="text-[13px] font-semibold">მთავარი კატეგორია</p>
        <p className="mt-1 text-[11px] font-light leading-4 text-black/55">
          პროდუქტის „სახლი" — მენიუ, breadcrumb და SEO ერთ პასუხს მოითხოვს.
          აქ შეცვლა ამ პროდუქტს სხვა კატეგორიაში გადაიტანს, და იმპორტი ამას
          აღარ გადააწერს.
        </p>

        <p className="mt-3 text-[12px]">
          <span className="font-medium">ახლა:</span>{" "}
          {current
            ? `${current.label_ka} (${current.slug})`
            : <span className="text-black/55">არ არის</span>}
          {subSlugs.length > 0 && (
            <span className="font-light text-black/55"> · {subSlugs.join(", ")}</span>
          )}
        </p>

        {/* Said plainly, because it is the whole point of the column: the
            spreadsheet still says something else, and will keep saying it. */}
        {movedByHand && (
          <p className="mt-1 text-[11px] font-light leading-4 text-[#7a5a12]">
            ⚠︎ ხელით გადატანილია. იმპორტის მიხედვით{" "}
            {imported ? `„${imported.label_ka}"` : "არცერთი"} — თქვენი არჩევანი
            მოქმედებს.
          </p>
        )}

        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium">კატეგორია</span>
            <select
              value={home}
              onChange={(e) => chooseHome(e.target.value)}
              className="h-8 min-w-[220px] border border-line-strong bg-white px-2 text-[12px] outline-none focus:border-black"
            >
              <option value="">აირჩიეთ…</option>
              {tops.map((c) => (
                <option key={c.id} value={c.id}>{c.label_ka} ({c.slug})</option>
              ))}
            </select>
          </label>
          <button
            onClick={() => void send({ action: "home.set", categoryId: home, subSlugs: subs })}
            disabled={busy || !home || !changed}
            className="eh-btn eh-btn--outlined !h-8 !px-3 !text-[11px]"
          >
            გადატანა
          </button>
          {movedByHand && (
            <button
              onClick={() => void send({ action: "home.clear" })}
              disabled={busy}
              className="text-[11px] font-light underline underline-offset-2 text-black/60"
            >
              იმპორტის კატეგორიის დაბრუნება
            </button>
          )}
        </div>

        {under.length > 0 && (
          <fieldset className="mt-3 border-0 p-0">
            <legend className="mb-1 text-[11px] font-medium">
              ქვეკატეგორია (სურვილისამებრ)
            </legend>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {under.map((c) => (
                <label key={c.id} className="flex items-center gap-1.5 text-[12px] font-light">
                  <input
                    type="checkbox"
                    checked={subs.includes(c.slug)}
                    onChange={(e) =>
                      setSubs((list) =>
                        e.target.checked
                          ? [...list, c.slug]
                          : list.filter((x) => x !== c.slug))
                    }
                  />
                  {c.label_ka}
                </label>
              ))}
            </div>
          </fieldset>
        )}
      </section>

      <section className="border border-line p-4">
        <p className="text-[13px] font-semibold">დამატებითი კატეგორიები</p>
        <p className="mt-1 text-[11px] font-light leading-4 text-black/55">
          პროდუქტი მთავარის გარდა სხვა კატეგორიებშიც გამოჩნდება. ქვეკატეგორიის
          არჩევისას იმ ქვეკატეგორიის გვერდზეც გამოჩნდება და მის მთავარ
          კატეგორიაშიც. გვერდის მისამართი ქვემოთ წერია.
        </p>

        <ul className="mt-3 space-y-2">
          {extra.length === 0 && (
            <li className="text-[12px] font-light text-black/55">დამატებითი კატეგორია არ არის.</li>
          )}
          {extra.map((id) => {
            const c = categories.find((x) => x.id === id);
            if (!c) return null;
            const where = place(c);
            return (
              <li key={id} className="flex items-center gap-3 text-[12px]">
                <span className="flex-1">{where.label}</span>
                <span className="font-light text-black/55">
                  {where.page ?? `${c.slug} — კატეგორიის ადგილი უცნობია`}
                </span>
                <button
                  onClick={() => void send({ action: "category.remove", categoryId: id })}
                  disabled={busy}
                  className="text-[11px] font-light underline underline-offset-2 text-black/60"
                >
                  წაშლა
                </button>
              </li>
            );
          })}
        </ul>

        <div className="mt-4 flex flex-wrap items-end gap-2">
          <select
            value={pick}
            onChange={(e) => setPick(e.target.value)}
            className="h-8 min-w-[220px] border border-line-strong bg-white px-2 text-[12px] outline-none focus:border-black"
          >
            <option value="">აირჩიეთ კატეგორია…</option>
            {sorted.map((c) => (
              <option key={c.id} value={c.id}>{place(c).label} ({c.slug})</option>
            ))}
          </select>
          <button
            onClick={() => void send({ action: "category.add", categoryId: pick })}
            disabled={busy || !pick}
            className="eh-btn eh-btn--outlined !h-8 !px-3 !text-[11px]"
          >
            დამატება
          </button>
        </div>
      </section>

      {error && <p className="text-[12px] text-sale lg:col-span-2">{error}</p>}
    </div>
  );
}
