/**
 * Which products are the same thing in another size (owner's item 5).
 *
 * Sizes are separate products in this catalogue, so the selector on a
 * product page moves between siblings. Nothing in the data says which
 * products those are — measured, not assumed:
 *
 *   · the ERP's `master_product_id` is unique on all 1,280 linked rows;
 *   · product names give 70 families over 262 products, of which only 31
 *     have one product per size — the rest hold several colours at the same
 *     size, and a selector built on them would offer one size three times.
 *
 * So the grouping is a person's decision, and this module only PROPOSES:
 * it finds the families whose sizes are all different, which are the ones a
 * single click can safely confirm. Everything else is left alone.
 *
 * Pure, so the suggestions an admin approves are the ones that get written.
 */

export type SizedProduct = { sku: string; name: string; size: string };

/**
 * The part of a name that is not the size.
 *
 * Both the product's own size and any other `NNNxNNN` token are removed, so
 * „NOAH ზეწარი 100x200" and „NOAH ზეწარი 120x200" land on the same stem.
 * Lower-cased and space-collapsed, because the names are typed by hand.
 */
export function sizeStem(name: string, size: string): string {
  /**
   * 🔴 THE NAMES ARE ZERO-PADDED AND THE SIZES ARE NOT.
   *
   * „MILKY COMFY POCKET ზამბარიანი მატრასი 070x140" against a size of
   * „70x140" used to strip the inner „70x140" and leave the „0" standing, so
   * that product got a stem of its own — „… მატრასი 0" — and dropped out
   * of its own family. Measured 2026-12-02: it is why MILKY COMFY POCKET was
   * never proposed as a family although both of its sizes are on the shop.
   *
   * So a plain NNNxNNN size is matched with its zero padding optional on
   * BOTH numbers, which works whichever side carries the zero. A size that
   * is not a plain pair („ერთადგილიანი 90x200 სმ") keeps the literal
   * match it always had: stripping the generic token out of it first would
   * leave „ერთადგილიანი სმ" behind instead of nothing.
   */
  const trimmed = size.trim();
  const pair = /^(\d{1,4})\s*[xX]\s*(\d{1,4})$/.exec(trimmed);
  const source = pair
    ? `0*${pair[1]}\\s*[xX]\\s*0*${pair[2]}`
    : trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  let out = source ? name.replace(new RegExp(source, "gi"), " ") : name;
  out = out.replace(/\b\d{2,4}\s*[xX]\s*\d{2,4}\b/g, " ");
  return out.replace(/\s+/g, " ").trim().replace(/^[,\-–—\s]+|[,\-–—\s]+$/g, "").toLowerCase();
}

export type Suggestion = {
  /** the key that would be written to every member */
  group: string;
  members: { sku: string; name: string; size: string }[];
};

/**
 * Families safe enough to offer as one click.
 *
 * A family is proposed ONLY when every member has a different size. A
 * repeated size means the family is split by something else — colour, most
 * often — and a size selector cannot represent that honestly.
 */
export function suggestVariantGroups(products: SizedProduct[]): Suggestion[] {
  const byStem = new Map<string, SizedProduct[]>();
  for (const p of products) {
    const size = p.size.trim();
    if (!size) continue;
    const stem = sizeStem(p.name, size);
    if (stem.length < 3) continue;
    const list = byStem.get(stem) ?? [];
    list.push({ ...p, size });
    byStem.set(stem, list);
  }

  const out: Suggestion[] = [];
  for (const [stem, members] of byStem) {
    if (members.length < 2) continue;
    const sizes = new Set(members.map((m) => m.size));
    if (sizes.size !== members.length) continue; // a colour axis hiding inside
    out.push({
      group: stem,
      members: [...members].sort((a, b) => a.size.localeCompare(b.size, "ka")),
    });
  }
  return out.sort((a, b) => b.members.length - a.members.length || a.group.localeCompare(b.group));
}

/**
 * The sizes a product page offers, current one included.
 *
 * Sorted so the list reads the same on every page of a group, and the
 * product being viewed is marked rather than removed — a selector that hides
 * the current choice leaves the customer unsure what they are looking at.
 */
export type SizeOption = { sku: string; slug: string; size: string; current: boolean };

export function sizeOptions(
  siblings: { sku: string; slug: string; size: string | null }[],
  currentSku: string,
): SizeOption[] {
  /**
   * One option per size. A hand-made group may hold two products at the same
   * size — the key is typed by a person — and the duplicate is dropped rather
   * than offered twice. The product being viewed always wins that contest:
   * dropping it would leave the page showing a size list that does not
   * contain the size on the page.
   */
  const bySize = new Map<string, SizeOption>();
  for (const s of siblings) {
    const size = (s.size ?? "").trim();
    if (!size) continue;
    const current = s.sku === currentSku;
    if (bySize.has(size) && !current) continue;
    bySize.set(size, { sku: s.sku, slug: s.slug, size, current });
  }
  const out = [...bySize.values()];
  // one option is not a choice
  if (out.length < 2) return [];
  return out.sort((a, b) => a.size.localeCompare(b.size, "ka", { numeric: true }));
}

// ---------------------------------------------------------------------
// ONE CARD PER ITEM, AND THE TWO AXES THAT REACH ITS SIBLINGS
// (owner's request, 2026-11-14)
// ---------------------------------------------------------------------

/**
 * 🔴 THE RULE THAT MAKES COLLAPSING SAFE.
 *
 * The owner asked that one item stop appearing as several cards. Collapsing a
 * family to one card HIDES its other members behind the product page, so it is
 * only honest while the page can actually reach them — and in this catalogue
 * it often cannot. Measured, 2026-11-14:
 *
 *   · 390 name-stem families cover 1,833 products;
 *   · **201 of them hold two products with the same size AND the same
 *     colour** — „NOAH ზეწარი 100x200" exists five times, same name, same
 *     size, no colour on any of them. A size/colour picker cannot tell those
 *     five apart, so four of them would simply vanish from the shop;
 *   · 86 have a member with neither a size nor a colour — nothing to pick;
 *   · 31 are collection names spanning several categories („legato" is 42
 *     products in 3 categories: a wardrobe, a bed and a chest are not one
 *     item in three sizes).
 *
 * So a member is ADDRESSABLE only when its (size, colour) pair is unique
 * within its group. Everything that is not addressable keeps its own card.
 * The invariant, tested in `tests/variants.test.ts`:
 *
 *     every product appears on exactly one card — as its group's card, or
 *     as its own.
 *
 * Nothing disappears, whatever anybody types into the group field.
 */

export type VariantFacts = {
  sku: string;
  slug: string;
  /** the group key, or "" / null for a product nobody has grouped */
  group: string | null;
  size: string;
  colour: string;
};

const clean = (v: string | null | undefined) => (v ?? "").replace(/\s+/g, " ").trim();

/** The pair the two pickers address a member by. */
export function axesKey(m: { size: string; colour: string }): string {
  return `${clean(m.size).toLowerCase()}\u0000${clean(m.colour).toLowerCase()}`;
}

/**
 * The members of one group, in the order every part of the system walks them.
 *
 * Sorted by sku so the card, the pickers and the collapse all agree about
 * which member owns a repeated (size, colour) pair. If they disagreed, one
 * product would be dropped from the listing by one rule and not offered by the
 * other — which is the disappearance this whole module exists to prevent.
 */
export function variantOrder<T extends { sku: string }>(members: T[]): T[] {
  return [...members].sort((a, b) => a.sku.localeCompare(b.sku));
}

/**
 * Everything the pickers actually lead to, starting from one member.
 *
 * 🔴 WHY THIS REPLACED A UNIQUENESS TEST. „A member is reachable when its
 * (size, colour) pair is unique" is WRONG, and the catalogue has the
 * counter-example: „essentials სააბაზანო ჩუსტები ნაცრისფერი" is three
 * products sized 36-38, 39-41 and — nothing. The sizeless one has a unique
 * pair, so the uniqueness test called it addressable; but an empty value is
 * never offered as a chip, and its colour is the same as its siblings' so the
 * colour axis is not a choice either. Nothing on the page led to it, and it
 * would have been collapsed off the shop.
 *
 * So reachability is now COMPUTED with the same `variantAxes` the page
 * renders, two clicks deep, instead of being predicted. Anything not in the
 * answer keeps its own card, whatever the reason — which makes the invariant
 * hold for shapes nobody has thought of yet.
 */
export function reachableFrom(members: VariantFacts[], fromSku: string): Set<string> {
  const out = new Set<string>([fromSku]);
  const first = variantAxes(members, fromSku);
  for (const option of [...first.sizes, ...first.colours]) {
    out.add(option.sku);
    const next = variantAxes(members, option.sku);
    for (const o of [...next.sizes, ...next.colours]) out.add(o.sku);
  }
  return out;
}

/**
 * The skus a group's two axes can single out, by the uniqueness of their
 * (size, colour) pair.
 *
 * Kept for the admin screen, which warns about a group holding two products
 * the pickers cannot tell apart. NOT used to decide what the listing hides —
 * see `reachableFrom` for why that would be unsafe.
 */
export function addressableSkus(members: VariantFacts[]): Set<string> {
  const seen = new Set<string>();
  const out = new Set<string>();
  for (const m of variantOrder(members)) {
    const key = axesKey(m);
    if (seen.has(key)) continue; // a later twin: not addressable, keeps its card
    seen.add(key);
    out.add(m.sku);
  }
  return out;
}

/**
 * Which products a listing should draw as cards.
 *
 * `better` picks the member that represents the family — the cheapest priced
 * one, so the card carries the family's entry price and the page a customer
 * lands on is the one they were shown. The input order is preserved, because
 * the caller sorts afterwards and a reshuffle here would change what
 * „default" order means on every listing.
 */
export function variantCards<T>(
  items: T[],
  facts: (item: T) => VariantFacts,
  better: (a: T, b: T) => number,
): T[] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const g = clean(facts(item).group);
    if (!g) continue;
    const list = groups.get(g);
    if (list) list.push(item);
    else groups.set(g, [item]);
  }
  if (groups.size === 0) return items;

  const keep = new Set<string>();
  for (const members of groups.values()) {
    // the card first — the cheapest priced member — then what its own pickers
    // lead to. Everything else keeps a card, so nothing is ever hidden behind
    // a page that cannot show it.
    const card = members.slice().sort(better)[0];
    const reach = reachableFrom(members.map(facts), facts(card).sku);
    keep.add(facts(card).sku);
    for (const m of members) {
      if (!reach.has(facts(m).sku)) keep.add(facts(m).sku);
    }
  }

  return items.filter((item) => {
    const f = facts(item);
    return !clean(f.group) || keep.has(f.sku);
  });
}

export type AxisOption = {
  value: string;
  sku: string;
  slug: string;
  current: boolean;
  otherValue?: string;
};

/**
 * The two pickers a product page offers.
 *
 * Each option links to a REAL sibling, chosen so that one click changes one
 * thing: picking a size keeps the colour if that combination exists, and
 * picking a colour keeps the size. Where it does not exist the link goes to
 * the nearest member on that axis rather than being hidden — which is what
 * makes every addressable member reachable in at most two clicks, proved in
 * `tests/variants.test.ts`.
 *
 * An axis with fewer than two values is not a choice and comes back empty.
 */
export function variantAxes(
  members: VariantFacts[],
  currentSku: string,
): { sizes: AxisOption[]; colours: AxisOption[] } {
  const ordered = variantOrder(members);
  const current = ordered.find((m) => m.sku === currentSku);
  if (!current) return { sizes: [], colours: [] };

  const axis = (
    valueOf: (m: VariantFacts) => string,
    otherOf: (m: VariantFacts) => string,
  ): AxisOption[] => {
    const wanted = clean(otherOf(current)).toLowerCase();
    /**
     * One chip per value, and WHICH member owns it is decided deterministically:
     *
     *   1. the product being viewed always owns its own value, so the page
     *      never links its own chip somewhere else;
     *   2. otherwise the first member in sku order takes the slot, and a later
     *      one may only take it over by matching the other axis when the
     *      incumbent does not — „pick a size, keep the colour";
     *   3. two members that both match equally never swap: the earlier one
     *      keeps it.
     *
     * Rule 3 is the one that matters beyond tidiness. Without it the slot went
     * to whichever twin came last, so which of two identical-looking products
     * was reachable depended on iteration order — and `variantCards` would
     * then hide a DIFFERENT one than the page can reach.
     */
    const slots = new Map<string, { option: AxisOption; exact: boolean }>();
    for (const m of ordered) {
      const value = clean(valueOf(m));
      if (!value) continue;
      const exact = clean(otherOf(m)).toLowerCase() === wanted;
      const isCurrent = m.sku === currentSku;
      const key=value.toLowerCase();
      const slot = slots.get(key);
      if (slot && !isCurrent && !(exact && !slot.exact)) continue;
      slots.set(key, {
        option: { value, sku: m.sku, slug: m.slug, current: false, ...(!exact&&!isCurrent?{otherValue:clean(otherOf(m))||"—"}:{}) },
        exact: exact || isCurrent,
      });
    }
    const list = [...slots.values()].map((s) => s.option);
    if (list.length < 2) return [];
    // the current value is marked, never removed: a picker that hides what is
    // on the page leaves the customer unsure what they are looking at
    for (const o of list) {
      o.current = o.value.toLowerCase() === clean(valueOf(current)).toLowerCase();
    }
    return list.sort((a, b) => a.value.localeCompare(b.value, "ka", { numeric: true }));
  };

  return {
    sizes: axis((m) => m.size, (m) => m.colour),
    colours: axis((m) => m.colour, (m) => m.size),
  };
}

/**
 * A product's variant facts, read from the shape the storefront already has.
 *
 * The field choices live here rather than at each call site, because the
 * listing and the product page must read them identically or a member becomes
 * a card in one place and a picker option in the other.
 *
 * 🔴 THE COLOUR IS THE PRODUCT'S OWN WORD (`colourName`), NOT `colors[0]`.
 * The curated swatch rows are fabric groups shared between products — the
 * seven „enric" tv-chairs have three distinct first swatches between them and
 * seven distinct colour words — so a picker built on the swatch saw two
 * products as one chip and the listing had to keep both as cards. The first
 * swatch remains the fallback for a product that carries no word of its own.
 *
 * It also has to match what the admin screen and `autogroup_variants` (0034)
 * read, which is the same column. One question, one answer.
 */
export function variantFactsOf(p: {
  sku: string;
  id: string;
  variantGroup?: string | null;
  dimensions?: { size?: string };
  sizeName?: string | null;
  colourName?: string | null;
  colors?: { name: string }[];
}): VariantFacts {
  return {
    sku: p.sku,
    slug: p.id,
    group: p.variantGroup ?? null,
    size: (p.sizeName ?? "").trim() || p.dimensions?.size || "",
    colour: (p.colourName ?? "").trim() || p.colors?.[0]?.name || "",
  };
}

// ---------------------------------------------------------------------
// WHICH ONE OF THE FAMILY THIS IS (owner's request, 2026-12-02)
// ---------------------------------------------------------------------

/**
 * The line's own identity, in the words a customer would use.
 *
 * 🔴 WHY THIS EXISTS RATHER THAN A STRING BUILT AT EACH CALL SITE. The chosen
 * size has to read the same on the basket, in the checkout summary, in the
 * order the customer looks back at and on the sales team's screen — four
 * places that previously said three different things, because only two of
 * them mentioned the colour and none of them mentioned the size at all. A
 * product whose name carries its size („SOVENE … 140x200") hid the gap; a
 * mattress called „მატრასი" does not.
 *
 * Empty for everything that has neither, which is most of the catalogue —
 * and the callers draw nothing rather than a stray separator.
 */
export function variantLabel(line: {
  size?: string | null;
  colour?: string | null;
}): string {
  return [line.size, line.colour]
    .map((v) => (typeof v === "string" ? v.trim() : ""))
    .filter(Boolean)
    .join(" · ");
}

/** Some legacy families contain variants with identical or missing axes.
 * Keep them accessible by real identity rather than inventing a size/colour. */
export function variantFallbackOptions(members:VariantFacts[],currentSku:string):AxisOption[]{
 if(!members.some(m=>m.sku===currentSku))return [];
 const reachable=reachableFrom(members,currentSku);
 if(members.every(m=>reachable.has(m.sku)))return [];
 return variantOrder(members).map(m=>({sku:m.sku,slug:m.slug,value:[clean(m.size),clean(m.colour),m.sku].filter(Boolean).join(" · "),current:m.sku===currentSku}));
}
