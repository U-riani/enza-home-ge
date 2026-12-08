#!/usr/bin/env bash
# Every import screen hands out its own Excel sample (owner's request, 2026-11-21).
#
# 🔴 WHY A GUARD AND NOT JUST THE FIVE EDITS. The panel had ONE template, for
# the Product Master, and four import screens with none — the full import, the
# prices, the APEX stock feed and the photographs — each with its own column
# names that a colleague could only learn by uploading a file and reading the
# refusal. Nothing in the repository said that was wrong, so the next import
# screen would have shipped the same way.
#
# The signal is deliberately the PARSE, not the file input: a component that
# reads an uploaded WORKBOOK is one whose columns have to be taught, while
# `ProductPhoto` and `MediaRow` take a single image and have nothing to teach.
# So: every admin component that imports `readWorkbook` must be rendered on a
# screen that also renders `<TemplateDownload`.
set -uo pipefail
cd "$(dirname "$0")/.."

bad=0

readers=$(grep -rl '^import .*readWorkbook' src/components/admin --include='*.tsx' | sort)
if [ -z "$readers" ]; then
  echo "  no workbook importers found — has the import screen moved?"
  exit 1
fi

for reader in $readers; do
  name=$(basename "$reader" .tsx)
  pages=$(grep -rl "<$name" src/app/admin --include='*.tsx' || true)
  if [ -z "$pages" ]; then
    echo "  $name reads an uploaded workbook but no admin screen renders it"
    bad=$((bad + 1))
    continue
  fi
  for page in $pages; do
    if ! grep -q '<TemplateDownload' "$page"; then
      echo "  $page uploads a spreadsheet ($name) with no Excel sample to download"
      echo "    (add <TemplateDownload kind=\"…\" />, and its columns to src/lib/import/templates.ts)"
      bad=$((bad + 1))
    fi
  done
done

# and every declared template is actually offered somewhere, so a kind cannot
# be written and then forgotten
for kind in $(grep -oE '^  "?[a-z-]+"?: \{$' src/lib/import/templates.ts | tr -d ' "{:' ); do
  if ! grep -rq "kind=\"$kind\"" src/app/admin src/components/admin --include='*.tsx'; then
    echo "  template \"$kind\" is declared but no screen offers it"
    bad=$((bad + 1))
  fi
done

if [ "$bad" -gt 0 ]; then
  echo "  $bad problem(s): an import screen without its sample"
  exit 1
fi
echo "  every spreadsheet import offers its own Excel sample"
