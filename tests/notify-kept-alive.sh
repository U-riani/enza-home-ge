#!/usr/bin/env bash
# Work that must outlive the response is wrapped in after().
#
# 🔴 FOUND ON PRODUCTION, 2026-11-04, by reading the server's own log after
# sending a real test request. `/api/requests` called `notifyNewRequest(...)`
# bare. On a serverless platform that is not „send it in the background", it
# is „send it if the container happens to still be alive" — and it was not:
#
#   [notify] failed: TypeError: fetch failed
#     Client network socket disconnected before secure TLS connection was
#     established — ECONNRESET, host: api.resend.com
#
# The request was stored and the customer saw their reference. Nobody was
# told. The checkout route had `after()` from the start and its own comment
# says a bare fire-and-forget „could not promise" this; the other route never
# got the lesson.
#
# A call is fine if it is awaited (it finishes before the response) or wrapped
# in after() (the platform keeps the function alive for it).
set -uo pipefail
cd "$(dirname "$0")/.."

bad=0
while IFS= read -r hit; do
  file=${hit%%:*}
  line=$(echo "$hit" | cut -d: -f2)
  # the call plus the line before it, so `after(() =>` on its own line counts
  ctx=$(sed -n "$((line > 1 ? line - 1 : 1)),${line}p" "$file" | tr -d '\n')
  case "$ctx" in
    *await*|*after\(*) ;;
    *)
      echo "  $file:$line — notification not awaited and not inside after()"
      echo "    $(echo "$ctx" | sed 's/^ *//' | cut -c1-100)"
      bad=$((bad + 1))
      ;;
  esac
done < <(grep -rn --include='*.ts' --include='*.tsx' -E "(notifyNew[A-Za-z]+|alertFailure)\(" src/app \
         | grep -v "^src/app/api/.*route\.ts:[0-9]*: *\*")

if [ "$bad" -gt 0 ]; then
  echo "  $bad call(s) can be cut off mid-request by the platform"
  exit 1
fi
echo "  every notification outlives its response (awaited, or inside after())"
