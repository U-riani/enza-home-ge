#!/usr/bin/env bash
# The admin panel must not be framed by the public shop — and the shop's
# document must stay one per language.
#
# 🔴 THE DAY THIS RULE WAS WRITTEN (owner's request, 2026-11-19). The shop's
# header, category bar, footer, basket drawer and every storefront provider
# lived in `src/app/layout.tsx` — the one layout that wrapped EVERY route. So
# /admin/* was served with the public menus above the owner's tools and the
# footer's link columns below them, and each admin screen first ran the
# storefront's five catalogue and pricing reads to draw chrome nobody there
# could use.
#
# 🔴 AND THE SAME DAY IT CHANGED SHAPE. The language moved into the path
# (`/ka/...`, `/en/...`), so the storefront's document is now
# `src/app/[lang]/layout.tsx` and the panel's own is `src/app/admin/layout.tsx`
# — what Next calls multiple root layouts, which exist only when there is NO
# top-level `src/app/layout.tsx`. Re-adding that file would undo both things at
# once: it would wrap the panel in whatever it renders, and it would stop
# `[lang]` being a root parameter, which is how every server component on the
# site learns which language it is in.
set -uo pipefail
cd "$(dirname "$0")/.."

SITE="src/app/[lang]/layout.tsx"
ADMIN="src/app/admin/layout.tsx"
SHELL_FILE="src/components/layout/SiteShell.tsx"
GLOBAL_404="src/app/global-not-found.tsx"
bad=0

# a comment that names a component is documentation, not a render
drop_comments() { grep -vE '(^|:)[0-9]+: *(\*|//|#|/\*)'; }

# ---------------------------------------------------------------- the pieces
for f in "$SITE" "$ADMIN" "$SHELL_FILE" "$GLOBAL_404" "src/app/[lang]/not-found.tsx" \
         "src/app/[lang]/page.tsx"; do
  if [ ! -f "$f" ]; then
    echo "  missing: $f"
    bad=$((bad + 1))
  fi
done
[ "$bad" -gt 0 ] && { echo "  the storefront/admin split is not in place"; exit 1; }

# --------------------------------- 1. there is no top-level layout any more
if [ -f "src/app/layout.tsx" ]; then
  echo "  src/app/layout.tsx is back. It wraps EVERY route — the admin panel"
  echo "    included — and it stops [lang] being a root parameter, so"
  echo "    next/root-params would return undefined for the whole site."
  bad=$((bad + 1))
fi

# ------------------------------------ 2. each section carries its own document
for f in "$SITE" "$ADMIN"; do
  grep -q "<html" "$f" || {
    echo "  $f does not render <html>, and a root layout must"
    bad=$((bad + 1))
  }
done
grep -q "<html" "$GLOBAL_404" || {
  echo "  $GLOBAL_404 must render its own <html>: it answers the routing layer"
  echo "    directly and composes with no layout at all"
  bad=$((bad + 1))
}
# anything else rendering <html> would mean a third document
# comments quote `<html lang>` while explaining the rule, so they are dropped
# here the same way they are everywhere else in this guard
strays=$(grep -rn "<html" src/app src/components 2>/dev/null | drop_comments \
  | cut -d: -f1 | sort -u \
  | grep -vF "$SITE" | grep -vF "$ADMIN" | grep -vF "$GLOBAL_404" || true)
if [ -n "$strays" ]; then
  echo "  more than two documents + the global 404 render <html>:"
  echo "$strays" | sed 's/^/    /'
  bad=$((bad + 1))
fi

# ------------------------------- 3. the storefront document renders the shell
grep -q 'SiteShell' "$SITE" || {
  echo "  $SITE does not render SiteShell — the shop would lose its chrome"
  bad=$((bad + 1))
}
grep -q 'LocaleProvider' "$SITE" || {
  echo "  $SITE does not render LocaleProvider — every client component would"
  echo "    fall back to Georgian while the server rendered English"
  bad=$((bad + 1))
}

# 🔴 AND THE GLOBAL 404 MUST STAY SELF-CONTAINED.
#
# Its predecessor, `src/app/not-found.tsx`, rendered the whole shop shell so a
# mistyped URL would keep the header and footer — and because Next ships the
# root not-found with every page of the app, the admin panel's own HTML came
# back carrying the rendered storefront shell, stock messages and all. Nothing
# looked wrong: the markup is never shown.
CHROME='<Header|<Footer|<CartDrawer|<ScrollToTop|<OrderRequestModal|<SiteShell|Provider>'
READS='getCategoryCounts|categoryTree|loadActivePricing|activePromotions|deliveryRule|stockMessageSettings|readMediaOverrides'
hits=$(grep -nE "$CHROME" "$GLOBAL_404" | drop_comments || true)
if [ -n "$hits" ]; then
  echo "  $GLOBAL_404 renders storefront chrome:"
  echo "$hits" | sed 's/^/    /'
  echo "    (the shop's own 404 is src/app/[lang]/not-found.tsx, which has it)"
  bad=$((bad + 1))
fi
hits=$(grep -nE "$READS" "$GLOBAL_404" | drop_comments || true)
if [ -n "$hits" ]; then
  echo "  $GLOBAL_404 reads storefront data for a page that answers a 404:"
  echo "$hits" | sed 's/^/    /'
  bad=$((bad + 1))
fi

# ------------------------------------------ 4. the panel brings none of it in
hits=$(grep -rnE "$CHROME|components/layout/(Header|Footer|SiteShell|CartDrawer)" \
  src/app/admin src/components/admin 2>/dev/null | drop_comments || true)
if [ -n "$hits" ]; then
  echo "  the admin panel pulls in the public shop's chrome:"
  echo "$hits" | sed 's/^/    /'
  bad=$((bad + 1))
fi

# 5. the panel is Georgian, by the owner's decision (2026-11-19). It may read
# the CONSTANTS (its <html lang> comes from them) but nothing that makes a
# screen depend on which language a visitor picked on the shop.
hits=$(grep -rnE 'from "@/lib/(locale-server|LocaleProvider|page-meta)"' \
  src/app/admin src/components/admin 2>/dev/null | drop_comments || true)
if [ -n "$hits" ]; then
  echo "  the admin panel reads the storefront's language:"
  echo "$hits" | sed 's/^/    /'
  echo "    (the panel is Georgian only — owner's request, 2026-11-19)"
  bad=$((bad + 1))
fi

# ------------------------------- 6. no public page outside the language tree
# A page left at the app root would render with no document at all, and its
# address would carry no language.
strays=$(find src/app -maxdepth 1 -name 'page.tsx' -o -maxdepth 1 -name 'template.tsx' | sort)
if [ -n "$strays" ]; then
  echo "  public page(s) outside src/app/[lang], so they have no document:"
  echo "$strays" | sed 's/^/    /'
  bad=$((bad + 1))
fi

if [ "$bad" -gt 0 ]; then
  echo "  $bad problem(s) with the storefront/admin layout split"
  exit 1
fi
echo "  two documents: the shop per language, the panel in Georgian; 404 self-contained"
