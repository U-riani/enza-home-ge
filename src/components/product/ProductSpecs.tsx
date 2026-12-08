"use client";

import { useState } from "react";
import type { Dimensions } from "@/data/product-shape";
import { useT } from "@/lib/LocaleProvider";

/**
 * Dimensions + technical specifications, as two tabs — the same split the
 * reference uses ("Boyutlar" / "Özellikler"). Only properties that exist on the
 * product are rendered; nothing is inferred or padded.
 */

const DIM_LABELS: [keyof Dimensions, string, string][] = [
  ["height", "სიმაღლე", "მმ"],
  ["width", "სიგანე", "მმ"],
  ["depth", "სიღრმე", "მმ"],
  ["seatSize", "საჯდომის ზომები (ს×სღ×სმ)", "მმ"],
  ["legHeight", "ფეხის / ბაზის სიმაღლე", "მმ"],
  ["packageSize", "შეფუთვის ზომები (ს×სღ×სმ)", "მმ"],
  ["weight", "წონა", "კგ"],
  ["size", "ზომა", ""],
];

export function ProductSpecs({
  dimensions,
  specs,
}: {
  dimensions: Dimensions;
  specs: [string, string][];
}) {
  const t = useT();
  const dimRows: [string, string][] = [];
  for (const [key, label, unit] of DIM_LABELS) {
    const v = dimensions[key];
    if (typeof v === "string" && v.trim()) {
      // the row's NAME and its UNIT are the component's own words, not the
      // catalogue's — so they go through the dictionary, not the term list
      dimRows.push([t(label), unit ? `${v} ${t(unit)}` : v]);
    }
  }
  for (const [label, value] of dimensions.extra ?? []) dimRows.push([label, value]);

  const tabs = [
    dimRows.length ? { id: "dims", label: t("ზომები"), rows: dimRows } : null,
    specs.length
      ? { id: "specs", label: t("ტექნიკური მახასიათებლები"), rows: specs }
      : null,
  ].filter(Boolean) as { id: string; label: string; rows: [string, string][] }[];

  const [active, setActive] = useState(tabs[0]?.id);

  if (!tabs.length) {
    return (
      <p className="text-[13px] font-light text-black/55">
        {t("ამ პროდუქტზე ტექნიკური მონაცემები ჯერ არ არის ხელმისაწვდომი.")}
      </p>
    );
  }

  const tab = tabs.find((candidate) => candidate.id === active) ?? tabs[0];

  return (
    <div>
      <div className="flex gap-6 border-b border-line">
        {tabs.map((item) => (
          <button
            key={t(item.id)}
            onClick={() => setActive(item.id)}
            aria-current={item.id === tab.id}
            className={`border-b-2 pb-3 text-[12px] font-semibold uppercase tracking-[0.04em] transition-colors ${
              item.id === tab.id ? "border-black text-black" : "border-transparent text-black/55 hover:text-black"
            }`}
          >
            {t(item.label)}
          </button>
        ))}
      </div>

      <dl className="divide-y divide-line">
        {tab.rows.map(([k, v]) => (
          <div key={k} className="flex flex-wrap justify-between gap-x-6 gap-y-1 py-[10px]">
            <dt className="text-[13px] font-light text-black/60">{k}</dt>
            <dd className="text-[13px] text-right">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
