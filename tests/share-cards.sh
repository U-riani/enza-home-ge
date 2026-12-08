#!/bin/bash
# Every public page says who it is.
#
# A page with no metadata of its own inherits the root layout's, which names
# the HOME page — same title, and an `og:url` of "/". Four pages were doing
# exactly that, so a shared /stores link claimed to be the home page and two
# pages competed for one title in search.
#
# A page passes if it declares metadata itself, or has a sibling layout that
# does. Client components cannot export metadata, which is why the layout
# counts.
#
# The HOME page is the one exception, and it is not a loophole: the
# storefront's own layout — `src/app/[lang]/layout.tsx` — builds its title and
# its card, so inheriting them is the correct answer rather than a missing one.
# The route is what identifies it: a page whose URL is just the language
# segment once the (group) segments are stripped out. Twice in one day
# (2026-11-19) the home page moved — into the `(site)` group, then under
# `[lang]` — and both times this check had to be about the ROUTE rather than
# about which file happens to sit beside it.
cd "$(dirname "$0")/.." || exit 1
EXPORTS='export (const|async function|function) (metadata|generateMetadata)'
missing=0
while IFS= read -r page; do
  dir=$(dirname "$page")
  route=${page#src/app}
  route=${route%/page.tsx}
  # route groups are parentheses in the folder name and nothing in the URL
  route=$(printf '%s' "$route" | sed -E 's#/\([^/]*\)##g')
  if [ -z "$route" ] || [ "$route" = "/[lang]" ]; then
    if grep -qE "$EXPORTS" 'src/app/[lang]/layout.tsx'; then continue; fi
    echo "  the home page has no card: src/app/[lang]/layout.tsx declares no metadata"
    missing=$((missing + 1))
    continue
  fi
  # it has to EXPORT its card, in any of the three shapes the app uses —
  # `export const metadata`, `export const generateMetadata = metaFor(…)` or
  # `export async function generateMetadata`. Matching the word „metadata"
  # anywhere would have been satisfied by `import type { Metadata }`, which is
  # how a first version of this check passed a page whose card had been
  # deleted.
  if grep -qE "$EXPORTS" "$page"; then continue; fi
  if [ -f "$dir/layout.tsx" ] && grep -qE "$EXPORTS" "$dir/layout.tsx"; then continue; fi
  echo "  no metadata: $page (add it, or a layout.tsx beside it)"
  missing=$((missing + 1))
done < <(find src/app -name "page.tsx" | grep -v "/admin/\|/api/")

# 🔴 And no title or label may interpolate a subtitle that is allowed to be
# empty. `${name} — ${subtitle}` put „მატრასი 060x120 —  | ენზა ჰოუმი" in the
# browser tab, in Google and on every shared link for 2,604 of the 3,204
# visible products, because 81% of the catalogue has no subtitle.
# `productTitle()` in lib/share.ts is the one place that decides whether the
# separator is printed.
dash=0
dangling=$(grep -rn --include='*.tsx' --include='*.ts' \
  -e '— ${[a-zA-Z_.]*[Ss]ubtitle}' src | grep -v '^src/lib/share.ts:' || true)
if [ -n "$dangling" ]; then
  echo "  a label joins a subtitle that may be empty, leaving a dangling dash:"
  echo "$dangling" | sed 's/^/    /'
  echo "    (use productTitle(name, subtitle) from @/lib/share)"
  dash=1
fi

if [ "$missing" -gt 0 ]; then
  echo "  $missing page(s) would be shared as the home page"
fi
if [ "$missing" -gt 0 ] || [ "$dash" -gt 0 ]; then
  exit 1
fi
echo "  every public page carries its own title and card"
