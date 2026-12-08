#!/bin/bash
# Grey text a customer cannot read.
#
# MEASURED on the live site: `text-black/45` is 3.35:1 against white and
# `text-black/40` is 2.85:1, while WCAG AA asks 4.5:1 at these sizes. They
# were carrying real information — facet counts, category counts, the
# struck-through old price, „327 მოდელი" — not decoration.
#
# `text-black/55` is the first step that passes (4.76:1), so that is the
# floor; the levels above it (60, 65, 70…) are the hierarchy and stay.
#
# Only TEXT is covered: `bg-black/40` and `border-black/20` are not text.
# A genuinely decorative mark can opt out with `readable-text-ok` written in
# the three lines above it, which keeps the exception visible in review.
cd "$(dirname "$0")/.." || exit 1

misses=0
while IFS= read -r hit; do
  file=${hit%%:*}
  rest=${hit#*:}
  num=${rest%%:*}
  start=$(( num > 3 ? num - 3 : 1 ))
  if sed -n "${start},${num}p" "$file" | grep -q "readable-text-ok"; then continue; fi
  echo "  $file:$num"
  misses=$((misses + 1))
done < <(grep -rn "text-black/\(5\|10\|15\|20\|25\|30\|35\|40\|45\|50\)\b" src 2>/dev/null)

# The brand blue is 3.95:1 on white, which is fine for a dot or a border and
# not for text. `text-enza-blue-deep` (#217db3, 4.52:1) is the text form; the
# brand colour itself is unchanged for every non-text use.
while IFS= read -r hit; do
  echo "  $hit"
  echo "    use text-enza-blue-deep for text — #2487c1 is 3.95:1 on white"
  misses=$((misses + 1))
done < <(grep -rn "text-enza-blue\b" src 2>/dev/null | grep -v "enza-blue-deep")

if [ "$misses" -gt 0 ]; then
  echo "  $misses place(s) under 4.5:1 on white — raise to black/55, or mark as decorative"
  exit 1
fi
echo "  no informational text below the readable floor (black/55 = 4.76:1)"
