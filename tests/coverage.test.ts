import {
  GROUP_LABEL, GROUP_NOTE, groupOf, summarise,
  type CoverageProduct,
} from "@/lib/coverage";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

const p = (over: Partial<CoverageProduct> = {}): CoverageProduct => ({
  sku: "1001", name_ka: "დივანი", brand: "Enza",
  is_visible: true, is_active: true, priced: true, ...over,
});

/**
 * The grouping is the whole point: a flat list of 1,983 rows is a list nobody
 * starts. The first group has to be the one a customer can buy today.
 */
check("visible, active and priced is the urgent group", groupOf(p()), "selling");
check("visible but unpriced cannot be bought yet", groupOf(p({ priced: false })), "visible");
check("hidden is dormant whatever else is true", groupOf(p({ is_visible: false })), "dormant");
check("inactive is dormant too", groupOf(p({ is_active: false })), "dormant");
check("hidden AND unpriced is still just dormant",
  groupOf(p({ is_visible: false, priced: false })), "dormant");
check("every group has a label and a note",
  (["selling", "visible", "dormant"] as const)
    .filter((g) => !GROUP_LABEL[g] || !GROUP_NOTE[g]), []);
check("the urgent group's note says where to start",
  GROUP_NOTE.selling.includes("დაიწყეთ"), true);

// ---- the summary -----------------------------------------------------
const unlinked = [
  p({ sku: "1" }),
  p({ sku: "2" }),
  p({ sku: "3", priced: false }),
  p({ sku: "4", is_visible: false }),
];
const summary = summarise(4355, 2372, unlinked);
check("the catalogue size is carried through", summary.products, 4355);
check("linked comes from the caller, not from the list", summary.linked, 2372);
check("unlinked is the list's length", summary.unlinked, 4);
check("the groups add up to the unlinked count",
  summary.groups.selling + summary.groups.visible + summary.groups.dormant, 4);
check("…and are counted correctly", summary.groups, { selling: 2, visible: 1, dormant: 1 });
check("the share is one decimal, not a long float", summary.percentLinked, 54.5);
check("an empty catalogue does not divide by zero",
  summarise(0, 0, []).percentLinked, 0);
check("a fully linked catalogue reads 100", summarise(10, 10, []).percentLinked, 100);

/**
 * The CSV this screen used to produce is gone (owner's rule, 2026-11-14:
 * the admin exports Excel and nothing else). What it carried — the group
 * beside each unlinked product, so a filtered file still explains itself —
 * is now a column in `admin-export.ts`, and `tests/export-excel.sh` is what
 * keeps a second format from appearing.
 */
check("the group label every export row carries is still defined",
  Boolean(GROUP_LABEL[groupOf(p({ sku: "0100" }))]), true);

console.log(`\n  ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
