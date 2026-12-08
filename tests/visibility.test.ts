import {
  visibilityState, visibilityBlock, VISIBILITY_LABEL,
} from "../src/lib/visibility";

let passed = 0;
let failed = 0;
function check(name: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) passed += 1;
  else {
    failed += 1;
    console.error(`  ✗ ${name}\n      expected ${JSON.stringify(expected)}`
      + `\n      got      ${JSON.stringify(actual)}`);
  }
}

check("both flags on means the shop shows it",
  visibilityState(true, true), "live");
check("hidden by hand",
  visibilityState(false, true), "hidden");

// 🔴 the case the switch must not pretend about: the storefront filter and the
// anon RLS policy BOTH require is_visible AND is_active, so a product that is
// inactive stays off the shop however the visibility flag is set
check("inactive wins over visible",
  visibilityState(true, false), "inactive");
check("inactive and hidden is still inactive",
  visibilityState(false, false), "inactive");

check("an inactive product cannot be switched from the panel",
  visibilityBlock(visibilityState(true, false)) !== null, true);
check("a hidden product can be switched",
  visibilityBlock(visibilityState(false, true)), null);
check("a live product can be switched",
  visibilityBlock(visibilityState(true, true)), null);

// every state has to be sayable, or the screen prints undefined
for (const s of ["live", "hidden", "inactive"] as const) {
  check(`${s} has a label`, typeof VISIBILITY_LABEL[s] === "string"
    && VISIBILITY_LABEL[s].length > 0, true);
}

console.log(`\nvisibility: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
