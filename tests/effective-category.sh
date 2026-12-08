#!/usr/bin/env bash
# Where a product IS, asked in only one way.
#
# 🔴 THE FAILURE THIS PREVENTS. `products.category_id` is what the Excel
# Product Master wrote; `products.effective_category_id` (0031) is that with
# the owner's hand move laid over it. They are different columns and they
# disagree on exactly the products somebody moved by hand — so a query that
# filters the storefront by the base column puts a moved product in its OLD
# category's listing while its own page, its breadcrumb and the menu counts
# all show the new one. Nothing errors; the shop simply contradicts itself on
# the products the owner cared enough to touch.
#
# So: no storefront query may filter `products` by the base columns. The admin
# may READ them — showing „the spreadsheet says X, you chose Y" side by side is
# the whole point of that screen — it just may not select the catalogue with
# them.
set -uo pipefail
cd "$(dirname "$0")/.."

fail=0

# `product_extra_categories.category_id` is a different table's own column and
# has no „effective" twin; it is matched out by requiring `products?…` context
# to be absent from the line's table name.
hits=$(grep -rn --include='*.ts' --include='*.tsx' \
  -E '(^|[^_a-z])(category_id=eq\.|subcategory_slugs=(cs|eq)\.)' src/ \
  | grep -v 'product_extra_categories' \
  | grep -v 'effective_' || true)

if [ -n "$hits" ]; then
  echo "effective-category: a query filters products by the base category column"
  echo "$hits" | sed 's/^/  /'
  echo "  use effective_category_id / effective_subcategory_slugs (migration 0031)"
  fail=1
fi

# The storefront's read must carry the generated columns, or `assemble()` has
# nothing to put in `product.category` and every card loses its category.
if ! grep -q 'effective_subcategory_slugs,effective_category_id' src/lib/catalogue.ts; then
  echo "effective-category: catalogue.ts no longer selects the effective columns"
  fail=1
fi

# The counts the menu prints come from a view; if it ever goes back to the base
# column a move is half-applied again, silently.
#
# The NEWEST definition is the one in force, found rather than named: this
# check used to read 0031 by name and went on passing after 0039 replaced the
# view, which would have let a rewrite drop either half unnoticed.
counts=$(grep -rl 'view public.v_category_counts' supabase/migrations/*.sql | sort | tail -1)
if [ -z "$counts" ]; then
  echo "effective-category: no migration defines v_category_counts"
  fail=1
else
  if ! grep -q 'effective_category_id' "$counts"; then
    echo "effective-category: $counts no longer joins the effective column"
    fail=1
  fi
  # …and the hand-added extra categories, or the menu prints a number that
  # disagrees with the listing it labels — see 0039.
  if ! grep -q 'v_product_extra_listings' "$counts"; then
    echo "effective-category: $counts counts no longer include the extra categories"
    fail=1
  fi
fi

# 🔴 THE BUG 0039 FIXED: `product_extra_categories` was written by the panel —
# which promises on screen that the product „სხვა კატეგორიებშიც გამოჩნდება" —
# and read by nothing the customer could see. A listing that stops reading the
# memberships is that same silent bug again.
if ! grep -q 'v_product_extra_listings' src/lib/catalogue.ts; then
  echo "effective-category: the storefront no longer reads the extra categories"
  echo "  the panel's „დამატებითი კატეგორიები\" would be invisible again (0039)"
  fail=1
fi

[ "$fail" = 0 ] && echo "effective-category: ok — one answer to „which category is this in\""
exit "$fail"
