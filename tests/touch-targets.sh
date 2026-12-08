#!/usr/bin/env bash
# Fails if a carousel dot is drawn without a thumb-sized hit area.
# Run: bash tests/touch-targets.sh
#
# The dots are 7×7 because that is how the reference draws them, and a 7×7
# BUTTON is a quarter of the smallest target a thumb reliably hits — the home
# page carries twenty of them. The fix keeps the dot and lays an invisible
# 27×27 box over it with `before:-inset-[10px]`, so the two have to travel
# together: a new slider that copies the dot and not the hit area is the
# regression this catches.
set -uo pipefail
cd "$(dirname "$0")/.."

dots=$(grep -rn 'h-\[7px\] w-\[7px\]' src/components || true)
total=$(printf '%s\n' "$dots" | grep -c . || true)
bare=$(printf '%s\n' "$dots" | grep -v 'before:-inset-\[10px\]' || true)

if [ -n "$bare" ]; then
  echo "  TOO SMALL TO TAP  a 7px dot with no enlarged hit area:"
  printf '%s\n' "$bare"
  exit 1
fi
echo "  $total dot groups, every one with a 27px hit area"
