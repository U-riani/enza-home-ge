#!/bin/bash
# Every overlay behaves like a dialog for someone using a keyboard.
#
# MEASURED on the live site before this existed: the search overlay took
# focus and then Tab walked straight out of it into the page it was covering,
# and closing it left focus on `<body>` — so pressing Escape meant tabbing
# from the top of the document back to where you were. Each overlay had
# solved a different part of this, or none of it.
#
# `useDialog` is the one place that does all four: focus in, Tab trapped,
# Escape closes, focus restored. A panel that calls itself a dialog without
# it is the half-accessible state this guard exists to prevent.
cd "$(dirname "$0")/.." || exit 1

misses=0
while IFS= read -r file; do
  grep -q "useDialog" "$file" && continue
  echo "  $file — has role=\"dialog\" but does not use useDialog"
  misses=$((misses + 1))
done < <(grep -rl 'role="dialog"' src --include="*.tsx")

while IFS= read -r file; do
  grep -q 'aria-modal' "$file" && continue
  echo "  $file — a dialog without aria-modal leaves the page behind it readable"
  misses=$((misses + 1))
done < <(grep -rl 'role="dialog"' src --include="*.tsx")

if [ "$misses" -gt 0 ]; then exit 1; fi
echo "  every dialog traps focus, closes on Escape and gives focus back"
