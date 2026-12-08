#!/usr/bin/env bash
# Fails if any customer-facing module can reach the unconfirmed catalogue price.
# Run: bash tests/no-price-bypass.sh
set -uo pipefail
cd "$(dirname "$0")/.."
fail=0
report() { echo "  BYPASS  $1"; fail=1; }

# 4. the listing payload must not carry the catalogue's zeroed price at all.
#    Nothing rendered it, but shipping a `price: 0` on every card is a loaded
#    gun: one future line reaching for it prints 0 ₾ as a real price.
if ! grep -q '"price" | "oldPrice"' src/data/product-shape.ts; then
  report "CardProduct no longer omits price/oldPrice — the API would ship a fake price"
fi
hits=$(grep -n "description, specs, dimensions, \.\.\.rest" src/lib/catalogue.ts || true)
[ -n "$hits" ] && report "forListing stopped dropping price/oldPrice:
$hits"

# 1. no catalogue-price fallback in UI code
hits=$(grep -rn "?? *p\.price\|?? *product\.price\||| *p\.price\||| *product\.price\|?? *pr\.price" \
  src/components src/app --include="*.tsx" --include="*.ts" 2>/dev/null \
  | grep -v "src/components/admin/" || true)
[ -n "$hits" ] && report "catalogue-price fallback:
$hits"

# 2. nothing customer-facing may read the internal legacy accessor
hits=$(grep -rn "legacyCataloguePrice" src/components src/app --include="*.tsx" --include="*.ts" 2>/dev/null \
  | grep -v "src/components/admin/" || true)
[ -n "$hits" ] && report "legacy accessor used in UI:
$hits"

# 3. usePrice must take exactly one argument (no injected fallback)
hits=$(grep -rn "usePrice(" src --include="*.tsx" | grep -v "PricingProvider.tsx" | grep "," || true)
[ -n "$hits" ] && report "usePrice called with a fallback:
$hits"

# 4. price sorting/bucketing must not read product.price
hits=$(grep -n "p\.price\|a\.price - b\.price\|b\.price - a\.price" src/lib/catalog.ts || true)
[ -n "$hits" ] && report "catalog.ts orders/filters on the legacy price:
$hits"

if [ "$fail" -eq 0 ]; then echo "  no price bypasses found"; fi
exit $fail
