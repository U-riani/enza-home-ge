#!/usr/bin/env bash
# A link must not change the visitor's language.
#
# 🔴 THE FAILURE THIS PREVENTS (2026-11-19). The shop writes 157 site-relative
# addresses as `/products/soft`, `/p/netha-1036660`, `/cart` — in components
# and in the navigation, footer and help DATA files. Under `/en/...` a plain
# `next/link` to `/cart` leaves the English shop and lands on the Georgian one
# (through the redirect in next.config.ts), mid-journey, with no error
# anywhere. One missed import is enough.
#
# So the storefront links through `components/ui/LocaleLink.tsx`, which adds
# the prefix at render time, and this guard holds the rule.
set -uo pipefail
cd "$(dirname "$0")/.."
bad=0

drop_comments() { grep -vE '(^|:)[0-9]+: *(\*|//|#|/\*)'; }

# ----------------------------------- 1. the storefront does not link directly
hits=$(grep -rn 'from "next/link"' src 2>/dev/null \
  | grep -v '^src/components/ui/LocaleLink.tsx:' \
  | grep -vE '^src/(app/admin|components/admin)/' || true)
if [ -n "$hits" ]; then
  echo "  storefront code imports next/link directly, so these links drop the language:"
  echo "$hits" | sed 's/^/    /'
  echo "    (use: import { LocaleLink as Link } from \"@/components/ui/LocaleLink\")"
  bad=$((bad + 1))
fi

# ------------------------------------- 2. and the panel does not link through it
# The owner's panel is Georgian and has no LocaleProvider; linking through the
# storefront's component there would only hide which rules apply where.
hits=$(grep -rn 'LocaleLink' src/app/admin src/components/admin 2>/dev/null | drop_comments || true)
if [ -n "$hits" ]; then
  echo "  the admin panel links through the storefront's LocaleLink:"
  echo "$hits" | sed 's/^/    /'
  bad=$((bad + 1))
fi

# --------------------------------- 3. nobody writes a language into an address
# `withLocale()` composes every prefix. A hand-written `/ka/...` in an href is
# a link that cannot follow the visitor, and it is invisible until somebody
# reading English clicks it. Two files are allowed to name a language: the
# switch, whose whole job is to leave the current one, and the global 404,
# which renders outside every provider and has no language to follow.
# The owner's panel is the third exception, and a narrow one: „/en გვერდის
# ნახვა" has to name the language, because its whole purpose is to open the
# page in the language being translated. The panel has no LocaleProvider and
# follows no visitor.
hits=$(grep -rnE '(href|push|replace)[=(][^)]*["`]/(ka|en)/' src 2>/dev/null \
  | grep -vE '^src/components/layout/LanguageSwitch.tsx:' \
  | grep -vE '^src/app/global-not-found.tsx:' \
  | grep -vE '^src/(app/admin|components/admin)/' | drop_comments || true)
if [ -n "$hits" ]; then
  echo "  a language is written into an address by hand:"
  echo "$hits" | sed 's/^/    /'
  echo "    (compose it with withLocale(locale, path) from @/lib/locale)"
  bad=$((bad + 1))
fi

# ------------------------------------- 4. and nobody reaches for a plain <a>
# 🔴 THE ONE THIS GUARD MISSED AT FIRST. `ProductBuyBox` linked „check stock in
# a showroom" with `<a href="/stores">` — a raw anchor, so it skipped
# LocaleLink entirely and took an English reader to the Georgian shop. It was
# found by counting unlocalised addresses in the rendered HTML of one English
# product page, not by this guard, which is why the rule is here now. A plain
# anchor is still right for `#fragments`, external addresses and the global
# 404, which renders outside every provider.
# `locale-links-ok` marks the few anchors that are right: a page that renders
# outside every provider has no language to follow and composes its own with
# `withLocale()`. One file does that — `NotFoundScreen`, the 404 shared by the
# global 404 (reached before any segment is matched) and the shop's own 404
# (rendered in Next's error document rather than in our layout). Neither can
# ask `next/root-params`, so that screen reads the language off the URL in the
# browser; the two page files themselves are kept exempt because they used to
# hold this markup.
hits=$(grep -rnE "<a [^>]*href=" src --include='*.tsx' 2>/dev/null \
  | grep -E 'href=\{?[`"]/[a-z]|href=\{(home|withLocale)' \
  | grep -v 'locale-links-ok' \
  | grep -vE '^src/app/global-not-found.tsx:' \
  | grep -vF 'src/app/[lang]/not-found.tsx:' \
  | grep -vE '^src/components/layout/NotFoundScreen.tsx:' \
  | grep -vE '^src/(app/admin|components/admin)/' | drop_comments || true)
if [ -n "$hits" ]; then
  echo "  a raw <a> points at a page of the shop, so it drops the language:"
  echo "$hits" | sed 's/^/    /'
  echo "    (use the LocaleLink import this file already has)"
  bad=$((bad + 1))
fi

if [ "$bad" -gt 0 ]; then
  echo "  $bad problem(s): a link could change the visitor's language"
  exit 1
fi
echo "  every storefront link keeps its language; the panel keeps out of it"
