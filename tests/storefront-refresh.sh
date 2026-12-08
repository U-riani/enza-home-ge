#!/usr/bin/env bash
# An edit in the panel must be on the shop at once.
#
# 🔴 WHAT WENT WRONG (owner's question, 2026-11-19). Every admin route that
# changed something public called `revalidatePath("/", "layout")` — except
# `master/apply`, the ONE import that creates products, renames them and hides
# them. It refreshed the panel's own cache and nothing else, so the owner would
# confirm an upload, see the new list in the panel, and the shop would keep
# serving the old catalogue until its read expired: up to an HOUR
# (`CATALOGUE_TTL`), with nothing to indicate anything was pending.
#
# Two rules keep that from coming back:
#
#   1. one chokepoint. `refreshStorefront()` is the only place that says „the
#      shop must show this now". Measured in 16.4.6: a path revalidation drops
#      the cached database reads along with the rendered pages, so it is
#      enough on its own today — the chokepoint also clears the reads BY NAME,
#      so the behaviour is stated rather than inherited, and one definition
#      means a new route cannot copy half of it;
#
#   2. every admin route is classified below. A new one fails this test until
#      somebody decides which list it belongs in, which is the point: the
#      failure mode here is silence, so the decision has to be forced.
set -uo pipefail
cd "$(dirname "$0")/.."

CHOKEPOINT="src/lib/revalidate.ts"
bad=0

# Routes whose writes a CUSTOMER can see. Each must call refreshStorefront().
PUBLIC="
[dataset]/publish
[dataset]/rollback
bulk
categories
master/apply
media
products/[sku]
products/photos
pricing/manual
products/variants
promotions
"

# Routes that change nothing on the shop. The reason matters as much as the
# name, so each carries one:
#   catalogue, export, [dataset]/history, master/rows  — reads only
#   master/upload, master/cancel  — stage rows for a preview; nothing is
#     applied to the catalogue until master/apply, which IS in the list above
#   media/upload  — the blob store's completion callback; the owner's choice
#     of picture is saved by `media`, which refreshes
#   templates  — hands out a blank Excel sample; it reads nothing and writes
#     nothing, so there is no change for the shop to show
#   orders/*, requests/*, staff, session  — nothing on the shop renders these
#   stock/*  — sellable quantity reaches a visitor through a live request to
#     /api/stock, never from a cached page, so there is nothing to invalidate
ADMIN_ONLY="
[dataset]/history
catalogue
export
master/cancel
master/rows
master/upload
media/upload
orders/[id]
orders/[id]/edit
orders/[id]/settlement
requests/[id]
session
staff
stock/adjust
stock/release
stock/sync
stock/warehouse
templates
"

listed() { printf '%s\n' "$2" | grep -qxF "$1"; }

# ------------------------------------------------- 1. every route classified
while IFS= read -r f; do
  name=${f#src/app/api/admin/}
  name=${name%/route.ts}
  in_pub=no; in_adm=no
  listed "$name" "$PUBLIC" && in_pub=yes
  listed "$name" "$ADMIN_ONLY" && in_adm=yes

  if [ "$in_pub" = no ] && [ "$in_adm" = no ]; then
    echo "  unclassified admin route: $name"
    echo "    Does a change made here show on the shop? Add it to PUBLIC (and"
    echo "    call refreshStorefront()) or to ADMIN_ONLY with the reason, in"
    echo "    tests/storefront-refresh.sh"
    bad=$((bad + 1))
    continue
  fi
  if [ "$in_pub" = yes ] && [ "$in_adm" = yes ]; then
    echo "  $name is in both lists"
    bad=$((bad + 1))
    continue
  fi

  if [ "$in_pub" = yes ] && ! grep -q 'refreshStorefront()' "$f"; then
    echo "  $name changes what customers see but never calls refreshStorefront()"
    echo "    — the shop would keep serving the old pages and the old data"
    bad=$((bad + 1))
  fi
  if [ "$in_adm" = yes ] && grep -q 'refreshStorefront()' "$f"; then
    echo "  $name is listed as admin-only but refreshes the shop"
    echo "    — move it to PUBLIC, or drop the call"
    bad=$((bad + 1))
  fi
done < <(find src/app/api/admin -name 'route.ts' | sort)

# a route named in PUBLIC that no longer exists would silently stop being checked
while IFS= read -r name; do
  [ -z "$name" ] && continue
  [ -f "src/app/api/admin/$name/route.ts" ] || {
    echo "  PUBLIC names a route that does not exist: $name"
    bad=$((bad + 1))
  }
done < <(printf '%s\n' "$PUBLIC")

# --------------------------------------------- 2. nobody bypasses the pair
hits=$(grep -rn 'revalidatePath(' src --include='*.ts' --include='*.tsx' \
  | grep -v "^$CHOKEPOINT:" | grep -vE '(^|:)[0-9]+: *(\*|//|#)' || true)
if [ -n "$hits" ]; then
  echo "  revalidatePath() called outside $CHOKEPOINT:"
  echo "$hits" | sed 's/^/    /'
  echo "    (call refreshStorefront() instead, so every route refreshes the"
  echo "     shop the same way and the rule has one definition)"
  bad=$((bad + 1))
fi

# ------------------------------------- 3. the pair itself, and the read's tag
grep -q 'revalidatePath("/", "layout")' "$CHOKEPOINT" || {
  echo "  $CHOKEPOINT no longer throws away the rendered pages"
  bad=$((bad + 1))
}
grep -q 'revalidateTag(STOREFRONT_TAG' "$CHOKEPOINT" || {
  echo "  $CHOKEPOINT no longer throws away the cached data"
  bad=$((bad + 1))
}
grep -q 'tags: \[STOREFRONT_TAG\]' src/lib/supabase.ts || {
  echo "  src/lib/supabase.ts no longer tags storefront reads — nothing the"
  echo "    shop reads could then be invalidated on demand"
  bad=$((bad + 1))
}

if [ "$bad" -gt 0 ]; then
  echo "  $bad problem(s): an admin change could stay invisible on the shop"
  exit 1
fi
echo "  every admin route classified; public ones refresh pages AND data"
