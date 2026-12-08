#!/bin/bash
# Indexing is decided in ONE place.
#
# 🔴 On 2026-10-30 `enzahome.ge` was attached to the project before its DNS
# existed, so every canonical link and all 3,299 sitemap URLs named a host
# answering SERVFAIL. Nothing was lost only because indexing happened to be
# off — an order of operations that lived in a comment.
#
# `lib/indexing.ts` now holds the rule (switch ON *and* a confirmed
# NEXT_PUBLIC_SITE_URL) and everything that opens the site to crawlers asks it.
# `next.config.ts` repeats the test inline because it is loaded before the
# app's module graph exists; it is allowed, and nothing else is.
cd "$(dirname "$0")/.." || exit 1

misses=0
while IFS= read -r hit; do
  file=${hit%%:*}
  case "$file" in
    src/lib/indexing.ts|next.config.ts) continue ;;
  esac
  # a mention in prose is fine; a comparison is not
  echo "$hit" | grep -q 'ALLOW_INDEXING *[=!]==\|ALLOW_INDEXING"\] *[=!]==' || continue
  # one exception, marked on the line above: the readiness screen must read the
  # RAW switch to report „on, but it does nothing" — the rule is applied after
  num=${hit#*:}; num=${num%%:*}
  start=$(( num > 3 ? num - 3 : 1 ))
  sed -n "${start},${num}p" "$file" | grep -q "indexing-rule-ok" && continue
  echo "  $hit"
  misses=$((misses + 1))
done < <(grep -rn "ALLOW_INDEXING" src next.config.ts 2>/dev/null)

if [ "$misses" -gt 0 ]; then
  echo "  decide indexing with indexingAllowed() from lib/indexing.ts"
  exit 1
fi
echo "  indexing is decided in one place, and it needs a confirmed address"
