#!/usr/bin/env bash
# The admin exports Excel, and nothing else (owner's rule, 2026-11-14).
#
# 🔴 WHY A GUARD AND NOT JUST A CONVERSION. The panel had one CSV export and
# one CSV template, and both were perfectly reasonable when they were written
# — a CSV is three lines of code and every spreadsheet opens it. That is
# exactly why a second one would appear: the next person needing a download
# writes the three lines. This fails the build instead.
#
# Reading a CSV an owner UPLOADS is untouched: `accept=".xlsx,.xls,.csv"` on a
# file input is an import, not an export, and refusing those would make the
# import screens worse for no gain. Comment lines are skipped, so the rule can
# be explained in the code it governs.
set -euo pipefail
cd "$(dirname "$0")/.."

fail=0
report() { echo "  $1"; fail=1; }
# a line that only TALKS about the pattern is not a download
code_only() { grep -vE '^\s*(\*|//|#)' ; }

# 1. a response that hands a table out in another format
while IFS= read -r hit; do
  report "non-Excel export response: $hit"
done < <(grep -rn "text/csv\|text/tab-separated" src/app/api/admin src/app/admin src/components/admin 2>/dev/null \
  | grep -vE ':\s*(\*|//)' || true)

# 2. an attachment that is not a workbook
while IFS= read -r hit; do
  case "$hit" in *xlsxFilename*|*.xlsx*) continue ;; esac
  report "attachment that is not .xlsx: $hit"
done < <(grep -rn "Content-Disposition" src/app/api/admin 2>/dev/null | grep -vE ':\s*(\*|//)' || true)

# 3. a link the owner clicks to download something that is not a workbook
while IFS= read -r hit; do
  case "$hit" in *.xlsx*) continue ;; esac
  report "download link that is not .xlsx: $hit"
done < <(grep -rn 'href="[^"]*"' src/app/admin src/components/admin 2>/dev/null \
  | grep "download" | grep -vE ':\s*(\*|//)' || true)

# 4. a table built into a file by hand in the browser
while IFS= read -r hit; do
  case "$hit" in *spreadsheetml*) continue ;; esac
  report "a file built in the browser that is not a workbook: $hit"
done < <(grep -rn "new Blob(" src/components/admin src/app/admin 2>/dev/null \
  | grep -vE ':\s*(\*|//)' || true)

if [ "$fail" -ne 0 ]; then
  echo "  the admin must export Excel only — see src/lib/xlsx.ts"
  exit 1
fi
echo "  every admin download is an Excel workbook"
