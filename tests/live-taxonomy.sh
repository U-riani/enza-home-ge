#!/usr/bin/env bash
# The categories the site offers are the categories the shop has.
#
# 🔴 THE FAILURE THIS PREVENTS. The taxonomy lived twice: in
# `product_categories`, which the owner edits in the panel, and in a literal
# compiled into the bundle that `taxonomy.ts` and `CatalogueProvider` fell
# back to whenever the read failed or returned nothing. The second copy cannot
# be kept correct — by 2026-12-02 it offered twelve paths the shop no longer
# had (`extra`, `extra/bookcases`, `dining/tv-units` … all answering 404) and
# knew nothing of the twenty-nine the owner had created, `tables` and `chairs`
# among them. A menu built from it names categories whose pages bring no
# products, which is precisely the bug that was reported.
#
# So: one tree, read from the database, and no compiled stand-in for it.
set -uo pipefail
cd "$(dirname "$0")/.."

fail=0

# 1. no second copy of the tree, anywhere
if grep -rn --include='*.ts' --include='*.tsx' -E '^export const CATEGORIES' src/; then
  echo "live-taxonomy: the compiled category tree is back"
  echo "  the owner's panel is the source; a literal copy is wrong the day after it is written"
  fail=1
fi

# 2. …and nothing falls back to one
hits=$(grep -rn --include='*.ts' --include='*.tsx' -E '(\?\?|:|return)\s*CATEGORIES\b' src/ || true)
if [ -n "$hits" ]; then
  echo "live-taxonomy: something still falls back to a compiled tree"
  echo "$hits" | sed 's/^/  /'
  fail=1
fi

# 3. the footer offers no category link it has not checked against that tree
if ! grep -q 'liveColumns(' src/components/layout/Footer.tsx; then
  echo "live-taxonomy: the footer no longer checks its category links"
  echo "  FOOTER_COLUMNS is a literal; unchecked, its drift reaches visitors as a 404"
  fail=1
fi
if grep -qE 'FOOTER_COLUMNS\.map\(' src/components/layout/Footer.tsx; then
  echo "live-taxonomy: the footer maps the literal straight into the markup"
  fail=1
fi

# 4. the server read keeps the last tree it saw rather than inventing one
if ! grep -q 'lastGood' src/lib/taxonomy.ts; then
  echo "live-taxonomy: categoryTree() no longer remembers the last tree it read"
  echo "  a failed read must degrade to what was true, or to nothing — never to a literal"
  fail=1
fi

[ "$fail" = 0 ] && echo "live-taxonomy: ok — one tree, and every category link checked against it"
exit "$fail"
