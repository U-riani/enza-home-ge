import "server-only";
import { selectSome } from "@/lib/supabase";
import { localised } from "@/lib/locale";
import { currentLocale, serverT } from "@/lib/locale-server";
import type { StockMessages } from "@/lib/availability";

/**
 * Promotions and site settings, read from the database (§6).
 *
 * The campaign text, its figure and the free-delivery threshold used to be
 * written into the pages. The threshold was in seven places and three of them
 * decided money — the cart's summary, the checkout's summary and the order
 * total — so a campaign that changed it would have made the site quote one
 * number and charge another.
 *
 * Read with the public key: RLS returns only live campaigns and settings
 * marked public, so nothing here can leak a draft.
 */

const TTL = 300;

/**
 * A campaign as the page shows it.
 *
 * 🔴 `title` AND `body` CARRY NO LANGUAGE SUFFIX ON PURPOSE (0036). The
 * database has `title_ka` and `title_en`; by the time a campaign reaches a
 * component it has already been resolved to the language being rendered, and
 * a field still called `title_ka` holding English would be a lie that the
 * next reader has to discover.
 */
export type Promotion = {
  code: string;
  title: string;
  body: string | null;
  discount_percent: number | null;
  discount_amount: number | null;
  placements: string[];
};

/** The row as the view returns it: both languages, unresolved. */
type PromotionRow = {
  code: string;
  title_ka: string;
  body_ka: string | null;
  title_en: string | null;
  body_en: string | null;
  discount_percent: number | null;
  discount_amount: number | null;
  placements: string[];
};

export type DeliveryRule = { freeOver: number; fee: number };

/** The values the site falls back to when the database cannot be reached. */
const DELIVERY_FALLBACK: DeliveryRule = { freeOver: 2000, fee: 60 };

export async function activePromotions(): Promise<Promotion[]> {
  const rows = await selectSome<PromotionRow>(
    "v_active_promotions?select=code,title_ka,body_ka,title_en,body_en," +
      "discount_percent,discount_amount,placements",
    TTL,
  );
  const locale = await currentLocale();
  /**
   * A campaign's English text, in three steps like everything else — except
   * that the middle step here is the UI dictionary rather than the catalogue's
   * terms: a campaign is a sentence somebody wrote, not a product name built
   * from furniture words. Until `title_en` is typed in the panel, the
   * dictionary is what lets „ახალი მომხმარებლის კამპანია" read in English.
   */
  const t = await serverT();
  return (rows ?? []).map((p) => ({
    code: p.code,
    title: localised(locale, t(p.title_ka), p.title_en),
    body: localised(locale, p.body_ka ? t(p.body_ka) : p.body_ka, p.body_en),
    discount_percent: p.discount_percent,
    discount_amount: p.discount_amount === null ? null : Number(p.discount_amount),
    placements: p.placements,
  }));
}

export async function promotionFor(placement: string): Promise<Promotion | null> {
  const all = await activePromotions();
  return all.find((p) => p.placements?.includes(placement)) ?? null;
}

/**
 * The wording §29 asks to be configurable, as the owner has set it.
 *
 * Reads the same public view the delivery rule does — one cached query serves
 * both. Anything missing or blank comes back undefined and the engine keeps
 * its own default, so an empty row can never blank the sentence on 405
 * product pages.
 */
export async function stockMessageSettings(): Promise<Partial<StockMessages>> {
  const rows = await selectSome<{ key: string; value: unknown }>(
    "v_public_settings?select=key,value",
    TTL,
  );
  if (!rows) return {};
  const text = (key: string) => {
    const row = rows.find((r) => r.key === key);
    const v = typeof row?.value === "string" ? row.value.trim() : "";
    return v || undefined;
  };
  return {
    outOfStockLabel: text("stock.out_of_stock_label"),
    outOfStockNote: text("stock.out_of_stock_note"),
    outOfStockShort: text("stock.out_of_stock_short"),
  };
}

/**
 * Is card payment switched on by the owner (§40)?
 *
 * Reads the same cached `v_public_settings` query the delivery rule does. An
 * unreadable settings table means OFF — the shop keeps taking cash, which it
 * has always done, rather than offering a card nobody has confirmed.
 */
export async function cardPaymentEnabled(): Promise<boolean> {
  const rows = await selectSome<{ key: string; value: unknown }>(
    "v_public_settings?select=key,value",
    TTL,
  );
  const row = rows?.find((r) => r.key === "payment.card_enabled");
  return Number(row?.value) === 1;
}

export async function deliveryRule(): Promise<DeliveryRule> {
  const rows = await selectSome<{ key: string; value: number }>(
    "v_public_settings?select=key,value",
    TTL,
  );
  if (!rows) return DELIVERY_FALLBACK;
  const get = (key: string, fallback: number) => {
    const row = rows.find((r) => r.key === key);
    const n = row ? Number(row.value) : NaN;
    return Number.isFinite(n) ? n : fallback;
  };
  return {
    freeOver: get("delivery.free_over", DELIVERY_FALLBACK.freeOver),
    fee: get("delivery.fee", DELIVERY_FALLBACK.fee),
  };
}

/** "100 ₾" or "10%" — whichever the campaign actually carries. */
export function promotionFigure(p: Promotion): string {
  if (p.discount_amount !== null) return `${p.discount_amount.toLocaleString("ka-GE")} ₾`;
  if (p.discount_percent !== null) return `${p.discount_percent}%`;
  return "";
}
