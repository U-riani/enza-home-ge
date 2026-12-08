#!/usr/bin/env bash
# The header stays on screen, and nothing quietly switches it off again.
#
# 🔴 THE FAILURE THIS PREVENTS, AND WHY NOTHING CAUGHT IT. The header already
# said `sticky top-0 z-40`, there was a scroll listener adding a shadow once
# the page passed 120px, and every review of the markup would have called it
# correct. MEASURED in a browser: at scrollY 1200 the header sat at −1160 —
# it had travelled the full distance, pinned to nothing. Two things did it,
# and either one alone is enough to break it again:
#
#   1. `body { overflow-x: hidden }`. The other axis then computes to `auto`,
#      which makes `body` a scrolling box, and `position: sticky` sticks to
#      its nearest scrolling ancestor — here a box that does not itself
#      scroll. It took four other sticky elements down with it: the listing
#      filters, the buy box and the cart summary. `overflow-x: clip` stops the
#      sideways overflow (the page really is 398px wide on a 375px phone)
#      without creating a scroll container.
#
#   2. A sticky element sticks within its PARENT. The header was sticky inside
#      a wrapper exactly as tall as itself plus the announcement bar, so it
#      had 40px of travel and then left with the wrapper.
set -uo pipefail
cd "$(dirname "$0")/.."

fail=0
css=src/app/globals.css
header=src/components/layout/Header.tsx

# 1. body must not become a scroll container
if grep -qE '^\s*overflow-x:\s*hidden' "$css"; then
  echo "sticky-header: body is a scroll container again (overflow-x: hidden)"
  echo "  use overflow-x: clip — hidden makes overflow-y compute to auto and kills sticky"
  fail=1
fi
if ! grep -qE '^\s*overflow-x:\s*clip' "$css"; then
  echo "sticky-header: the sideways overflow is no longer contained at all"
  echo "  the page is wider than a phone (measured 398px at 375px) — keep overflow-x: clip"
  fail=1
fi

# 2. the pinned box must not be the header nested inside a short wrapper
if grep -qE '<header$' "$header" && grep -A 2 '<header$' "$header" | grep -q 'sticky'; then
  echo "sticky-header: the <header> element is sticky again"
  echo "  it sticks only within its parent; pin the wrapper that is a child of the page"
  fail=1
fi
if ! grep -q 'sticky top-0 z-40' "$header"; then
  echo "sticky-header: nothing in the header is pinned any more"
  fail=1
fi

# 3. …and the announcement bar must stay outside it, or it is pinned too and
#    eats 40px of every screen
bar=$(grep -n '<AnnouncementBar />' "$header" | head -1 | cut -d: -f1)
pin=$(grep -n 'sticky top-0 z-40' "$header" | head -1 | cut -d: -f1)
if [ -z "$bar" ] || [ -z "$pin" ] || [ "$bar" -gt "$pin" ]; then
  echo "sticky-header: the announcement bar is inside the pinned box (or gone)"
  echo "  it should scroll away; only the search and the navigation stay"
  fail=1
fi

# 4. whatever else pins itself must clear the header rather than hide under it
if ! grep -q 'eh-under-header' "$css"; then
  echo "sticky-header: the shared offset below the header is gone"
  fail=1
fi
for f in src/components/product/ListingView.tsx src/components/product/ProductBuyBox.tsx "src/app/[lang]/cart/page.tsx"; do
  if grep -qE 'sticky[^"]*top-6|top-6[^"]*sticky' "$f"; then
    echo "sticky-header: $f pins itself 24px from the top — under the header"
    echo "  use eh-under-header, which offsets by the measured header height"
    fail=1
  fi
done

[ "$fail" = 0 ] && echo "sticky-header: ok — the header stays, and nothing pins under it"
exit "$fail"
