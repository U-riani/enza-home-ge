#!/bin/bash
# An admin screen never calls a failed read "nothing".
#
# MEASURED in the panel audit: 33 reads ended in `.catch(() => [])`, so a
# database that refused to answer produced „შეკვეთა ჯერ არ მიგვიღია", an empty
# audit trail, an empty customer list and an empty stock table — each one a
# sentence the owner would have believed, with nothing logged and nothing shown.
#
# Reads go through `read()` from `lib/admin-read.ts` and the screen shows
# `<ReadFailure>`. Where an empty fallback really is the right answer, the line
# above it says `honest-read-ok` and why.
cd "$(dirname "$0")/.." || exit 1

misses=0
while IFS= read -r hit; do
  file=${hit%%:*}; rest=${hit#*:}; num=${rest%%:*}
  # a line that only TALKS about the pattern (a doc comment) is not a read
  line=$(sed -n "${num}p" "$file")
  case "$(echo "$line" | sed 's/^[[:space:]]*//')" in \*|//*|"* "*) continue ;; esac
  start=$(( num > 6 ? num - 6 : 1 ))
  sed -n "${start},${num}p" "$file" | grep -q "honest-read-ok" && continue
  echo "  $file:$num"
  misses=$((misses + 1))
done < <(grep -rn "catch(() => \[\])\|catch(() => null)\|catch(() => ({}))" src/app/admin src/lib 2>/dev/null)

if [ "$misses" -gt 0 ]; then
  echo "  $misses read(s) would show a failure as an empty screen"
  exit 1
fi
echo "  no admin read turns a failure into an empty screen"
