#!/usr/bin/env bash
# Every filter the listing offers must survive the address bar.
#
# 🔴 THE DEFECT THIS GUARDS. A facet lives in three places: the `Facets` type,
# `toParams` (which writes it into the URL the client refetches with and the
# customer shares) and `listingQueryFromParams` (which reads it back on the
# server). Add a facet and forget either half and NOTHING fails: the chips
# tick, the listing even refilters on the client's next fetch — but the filter
# is dropped on reload, lost from a shared link, and absent from the
# server-rendered first page, so the HTML a crawler sees ignores it.
#
# Found while adding the size filter (owner's item 8, 2026-12-03): the type
# compiled green with `toParams` still writing only three of the four.
set -euo pipefail
cd "$(dirname "$0")/.."

TYPE=src/lib/catalog.ts
WRITE=src/components/product/ListingView.tsx
READ=src/lib/listing.ts

# the keys of `Facets`, read out of the type itself rather than listed here
keys=$(awk '/^export type Facets = \{/{f=1;next} f&&/^\};/{exit} f' "$TYPE" \
       | grep -oE '^\s{2}[a-z][a-zA-Z]*(\??):' | tr -d ' ?:' | sort -u)

[ -n "$keys" ] || { echo "facet-params: could not read the Facets keys from $TYPE"; exit 1; }

fail=0
n=0
for k in $keys; do
  n=$((n + 1))
  # scoped to the body of `toParams`: `facets.size` also appears in the badge
  # count and in every checkbox, so an unscoped grep passed while the URL had
  # silently lost the parameter — which is the whole defect being guarded
  awk '/^function toParams\(/{f=1} f&&/^\}/{exit} f' "$WRITE" | grep -q "facets\.$k" \
    || { echo "NOT IN THE URL: facets.$k is never appended inside toParams ($WRITE)"; fail=1; }
  awk '/export function listingQueryFromParams/{f=1} f' "$READ" | grep -qE "^\s+$k:" \
    || { echo "NOT READ BACK: $k is never parsed in listingQueryFromParams ($READ)"; fail=1; }
done

# ---------------------------------------------------------------------------
# A facet must not be fed from a field that only a BUILD can see.
#
# 🔴 THE DEFECT THIS GUARDS, found on the size filter's first day. The size
# facet read `dimensions.size`, which prefers the published „ზომა" attribute —
# and `product_attributes` is loaded only by `assemble(..., { attrs: true })`,
# which is the build and never a listing request. So the prerendered page
# offered „90x190 (17)" and clicking it asked the API, which could see 555 of
# the 601 sized products and answered with 3 cards. Nothing failed: the types
# were green, the tests were green, and the two numbers were computed from two
# different sets of products.
if grep -nE 'sizes?\s*=\s*new Map\(.*dimensions' "$READ" >/dev/null; then
  echo "BUILD-ONLY FIELD: the size facet reads dimensions.size in $READ —"
  echo "  that field is empty on the request-time path, so the chip count and"
  echo "  the filtered result disagree. Use Product.sizeName."
  fail=1
fi
grep -q "p.sizeName" "$READ" || {
  echo "NOT FOUND: $READ no longer builds the size lookup from Product.sizeName"; fail=1; }

if [ "$fail" -eq 0 ]; then
  echo "facet-params: ok — $n facet(s) round-trip the URL; size reads a path-independent field"
fi
exit "$fail"
