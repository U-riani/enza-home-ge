import { INVENTORY, INVENTORY_BY_SKU, type InventoryRecord } from "@/data/inventory";
import { DEFAULT_LOCALE, translator, type Locale } from "@/lib/locale";
import { LEAD_TIME, MASTER, MASTER_BY_SKU, type MasterRecord, type ProductionType } from "@/data/master";

/**
 * The availability engine.
 *
 * Combines the three separate data sources — catalogue, weekly inventory and
 * monthly Master File — into the single state the UI renders. All the wording
 * lives here so no product ever hard-codes its own lead-time message.
 */

export type AvailabilityState =
  | "in-stock"
  | "orderable-mts"
  | "orderable-mto"
  | "unavailable"
  /**
   * The live source has a figure for this product and the figure is zero.
   *
   * Distinct from `unknown` on purpose. Before this existed, a product the
   * ERP reported as out of stock read "დასაზუსტებელია" — word for word what a
   * product nobody has any data about reads. Two different facts, one
   * sentence: we know this shelf is empty, and we do not know about the other
   * one. The customer can order either, but only one of them needs checking.
   */
  | "out-of-stock"
  /**
   * No Master File row for this SKU. The price list covers 413 of the 600
   * catalogue products, so the rest have no MTS/MTO information at all. That is
   * not the same as being unavailable, and the UI must not claim it is.
   */
  | "unknown";

export type Availability = {
  state: AvailabilityState;
  /** headline shown in the buy box and on the card */
  label: string;
  /** second line, when the product has to be ordered in */
  note?: string;
  quantity: number;
  productionType: ProductionType | null;
  leadTime: string | null;
  canOrder: boolean;
  /**
   * The live source has a row for this product and it is empty.
   *
   * Distinct from `quantity === 0`, which is also what a product with no data
   * at all reports. This is the only reading the DATABASE will act on:
   * `check_cart_availability` and `place_order` refuse a line whose product
   * has a stock row and not enough in it, and allow one with no row at all.
   * So this is what decides whether a product may enter the priced basket —
   * without it the storefront invites an order the checkout then refuses
   * (§20, §29).
   */
  knownEmpty: boolean;
  /** true while either source is still demo data */
  isDemo: boolean;
};

/**
 * The language the engine is currently speaking (owner's request, 2026-11-20).
 *
 * 🔴 WHY A MODULE VARIABLE AND NOT A PARAMETER. This engine composes the
 * sentences a customer reads about stock — „მარაგშია — 3 ერთეული" — and it is
 * called from ~20 places, on the server and in the browser, several of them
 * inside pure helpers that have no business knowing about locales. The
 * wording the OWNER types is installed exactly the same way
 * (`setActiveStockMessages`), through the same two seams: the shell on the
 * server and `BusinessDataProvider` in the browser. One more value travels
 * the same road rather than a locale argument reaching twenty call sites.
 */
let activeLocale: Locale = DEFAULT_LOCALE;

export function setActiveLocale(locale: Locale): void {
  activeLocale = locale;
}

/** The dictionary for the sentence being composed. */
function t(georgian: string): string {
  return translator(activeLocale)(georgian);
}

const UNIT = "ერთეული";

/**
 * The sentence §29 asks to be configurable.
 *
 * „All products remain visible even if available quantity is zero. Instead of
 * normal price/Add to Cart, show a configurable message…" — and until now it
 * was three string literals in this file, so changing a word needed a
 * developer and a deploy. 405 products show it today.
 *
 * The defaults are exactly what the site said before, so nothing moves until
 * the owner edits a setting. A blank or missing value falls back here rather
 * than printing an empty line.
 */
export type StockMessages = {
  /** the headline, shared with the made-to-order states (they say the same) */
  outOfStockLabel: string;
  /** the second line, only for a shelf the ERP reports as empty */
  outOfStockNote: string;
  /** the compact form on a card, where there is room for one line */
  outOfStockShort: string;
};

export const DEFAULT_STOCK_MESSAGES: StockMessages = {
  outOfStockLabel: "ადგილზე არ არის — შეკვეთა შესაძლებელია",
  outOfStockNote: "მიწოდების ვადას სალესი დაგიზუსტებთ",
  outOfStockShort: "ადგილზე არ არის — შეკვეთით",
};

let activeMessages: StockMessages = DEFAULT_STOCK_MESSAGES;

/**
 * Installs the owner's wording, on the server during render and on the client
 * through `BusinessDataProvider` — the same two seams `setActiveBusinessData`
 * uses, so one page cannot render two different sentences.
 */
export function setActiveStockMessages(next: Partial<StockMessages> | null): void {
  const clean = (value: unknown, fallback: string) =>
    typeof value === "string" && value.trim() ? value.trim() : fallback;
  activeMessages = {
    outOfStockLabel: clean(next?.outOfStockLabel, DEFAULT_STOCK_MESSAGES.outOfStockLabel),
    outOfStockNote: clean(next?.outOfStockNote, DEFAULT_STOCK_MESSAGES.outOfStockNote),
    outOfStockShort: clean(next?.outOfStockShort, DEFAULT_STOCK_MESSAGES.outOfStockShort),
  };
}

/** What the engine is currently saying, for the admin screen to show. */
export function stockMessages(): StockMessages {
  return activeMessages;
}

/**
 * Active business data.
 *
 * Defaults to the snapshots baked into the repo. When the owner publishes a
 * version from the admin panel, `setActiveBusinessData` swaps these maps for
 * the stored ones — on the server during render, and on the client through
 * `BusinessDataProvider`. Every existing caller of `availabilityFor` keeps its
 * signature; only the data behind it changes.
 */
let activeInventory: Map<string, InventoryRecord> = INVENTORY_BY_SKU;
let activeMaster: Map<string, MasterRecord> = MASTER_BY_SKU;
let inventoryIsDemo = INVENTORY.isDemo;
let masterIsDemo = MASTER.isDemo;

export function setActiveBusinessData(next: {
  inventory?: InventoryRecord[] | null;
  master?: MasterRecord[] | null;
}) {
  if (next.inventory && next.inventory.length) {
    activeInventory = new Map(next.inventory.map((r) => [r.sku, r]));
    inventoryIsDemo = false;
  }
  if (next.master && next.master.length) {
    activeMaster = new Map(next.master.map((r) => [r.sku, r]));
    masterIsDemo = false;
  }
}

/**
 * Availability for one SKU, optionally against a quantity from elsewhere.
 *
 * `override` is how live stock reaches this engine (§12, §17): the ERP mirror
 * now fills `inventory`, and `v_product_availability` computes the sellable
 * figure. Rather than a second copy of the wording and the MTS/MTO rules,
 * that number is handed in here and everything below is unchanged.
 *
 *   · a number  — authoritative sellable stock. 0 means a real zero, so the
 *     product falls through to its lead-time state exactly as a zero from the
 *     snapshot would;
 *   · `null`    — the live source knows nothing about this SKU. 1,983 of the
 *     4,355 products are in that position, and they must keep reading as
 *     unknown-but-orderable. Treating "no data" as "none" would stop the site
 *     selling nearly half its catalogue.
 */
export function availabilityForQuantity(
  sku: string,
  override: number | null,
): Availability {
  const master = activeMaster.get(sku);
  const live = override !== null;
  const isDemo = live ? false : inventoryIsDemo || masterIsDemo;

  /**
   * The live stock export lists only products that actually have stock, so a
   * missing row means none on hand rather than a hard zero of its own
   * authority. Either way the product falls through to the Master file's
   * MTS/MTO lead times below; the distinction only matters when there is no
   * Master row either, which is handled as `unknown`.
   *
   * `quantity` here is sellable stock: on hand minus units already reserved.
   */
  const inv = activeInventory.get(sku);
  const quantity = live
    ? (override as number)
    : inventoryIsDemo ? 0 : inv?.quantity ?? 0;

  /**
   * Only the ERP mirror can say a shelf is empty.
   *
   * The snapshot cannot: that export carries no zero rows at all, so a product
   * missing from it has no stock on hand *as far as that file goes* — which is
   * why 1,983 products stay sellable. A zero from the live source is a fact,
   * and it is the same fact the database refuses an order on.
   */
  const knownEmpty = live && quantity <= 0;

  if (quantity > 0) {
    return {
      state: "in-stock",
      label: `${t("მარაგშია")} — ${quantity} ${t(UNIT)}`,
      quantity,
      productionType: master?.productionType ?? null,
      leadTime: null,
      canOrder: true,
      knownEmpty: false,
      isDemo,
    };
  }

  /**
   * A live zero with no Master row: out of stock, and still orderable. The
   * lead time is the sales team's to quote — the ERP mirror holds quantities,
   * not production times (§3.1).
   */
  if (!master && live) {
    return {
      state: "out-of-stock",
      label: activeMessages.outOfStockLabel,
      note: activeMessages.outOfStockNote,
      quantity: 0,
      productionType: null,
      leadTime: null,
      canOrder: true,
      knownEmpty: true,
      isDemo: false,
    };
  }

  // absent from the Master File and with no live figure: unknown, never
  // assumed unavailable
  if (!master) {
    return {
      state: "unknown",
      label: t("მარაგის ინფორმაცია მიუწვდომელია"),
      note: t("დაგვიკავშირდით ხელმისაწვდომობის დასაზუსტებლად"),
      quantity: 0,
      productionType: null,
      leadTime: null,
      canOrder: true,
      knownEmpty: false,
      isDemo,
    };
  }

  const productionType = master.productionType ?? null;
  if (master.orderable && productionType) {
    const lead = LEAD_TIME[productionType].label;
    return {
      state: productionType === "MTS" ? "orderable-mts" : "orderable-mto",
      label: activeMessages.outOfStockLabel,
      note: `${t("ჩამოსვლის ვადა")}: ${t(lead)}`,
      quantity: 0,
      productionType,
      leadTime: lead,
      canOrder: true,
      knownEmpty,
      isDemo,
    };
  }

  return {
    state: "unavailable",
    label: t("ამჟამად მიუწვდომელია"),
    quantity: 0,
    productionType: null,
    leadTime: null,
    canOrder: false,
    knownEmpty,
    isDemo,
  };
}

/** The snapshot's answer, unchanged — what every caller had before live stock. */
export function availabilityFor(sku: string): Availability {
  return availabilityForQuantity(sku, null);
}

/**
 * SKUs that can actually be ordered, shortest lead time first.
 *
 * Stock and lead times live in these local snapshots, not in the catalogue
 * database, so the homepage rail picks its SKUs here and then asks the
 * database for just those products — rather than loading 3,204 products to
 * keep twelve of them.
 */
export function orderableSkus(limit = 12): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const take = (sku: string) => {
    if (seen.has(sku) || out.length >= limit) return;
    seen.add(sku);
    out.push(sku);
  };

  if (!inventoryIsDemo) {
    for (const [sku, r] of activeInventory) if (r.quantity > 0) take(sku);
  }
  for (const pass of ["MTS", "MTO"] as const) {
    for (const [sku, m] of activeMaster) {
      if (m.orderable && m.productionType === pass) take(sku);
    }
  }
  return out;
}

/** Compact wording for product cards, where there is no room for two lines. */
export function shortAvailability(a: Availability): string {
  switch (a.state) {
    case "in-stock":
      return `${t("მარაგშია")} — ${a.quantity} ${t(UNIT)}`;
    case "orderable-mts":
    case "orderable-mto":
      return `${t("შეკვეთით")} — ${t(a.leadTime ?? "")}`;
    case "out-of-stock":
      return activeMessages.outOfStockShort;
    case "unknown":
      return t("დასაზუსტებელია");
    default:
      return t("მიუწვდომელია");
  }
}

export const AVAILABILITY_FILTERS: { value: AvailabilityState; label: string }[] = [
  { value: "in-stock", label: "მარაგშია" },
  { value: "orderable-mts", label: "შეკვეთით — 1–2 თვე" },
  { value: "orderable-mto", label: "შეკვეთით — 2–3 თვე" },
  { value: "out-of-stock", label: "ადგილზე არ არის — შეკვეთით" },
  { value: "unavailable", label: "მიუწვდომელია" },
  { value: "unknown", label: "დასაზუსტებელია" },
];

/**
 * Freshness banner for the products page and the admin dashboard.
 *
 * This module is imported by client components (every product card resolves
 * availability), so it must never pull in the compiled catalogue: that single
 * import put 1.3 MB of product data into the browser bundle. Anything that
 * needs to count catalogue SKUs does it where the catalogue lives — on the
 * server.
 */
export function dataFreshness() {
  return {
    inventory: {
      lastUpdated: INVENTORY.lastUpdated,
      isDemo: inventoryIsDemo,
      sourceFile: INVENTORY.sourceFile,
      count: activeInventory.size,
    },
    master: {
      lastUpdated: MASTER.lastUpdated,
      isDemo: masterIsDemo,
      sourceFile: MASTER.sourceFile,
      count: activeMaster.size,
    },
  };
}
