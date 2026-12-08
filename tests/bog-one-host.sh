#!/usr/bin/env bash
# Every BoG hostname lives in ONE file.
#
# 🔴 THE DEFECT THIS GUARDS. `bog.ts` held `oauth2.bog.ge` and `api.bog.ge` as
# constants and a comment asserting that sandbox was the same host. It is not:
# BoG runs `oauth2-sandbox.bog.ge`, `api-sandbox.bog.ge` and
# `payment-sandbox.bog.ge`, and a sandbox credential offered to the LIVE server
# is refused with the exact wording of a wrong secret —
#
#   401 {"error":"unauthorized_client","error_description":"Invalid client secret"}
#
# — so the mistake is invisible in the error. A second hostname written
# anywhere else brings the whole class of bug straight back, which is why this
# is a grep and not a code review.
set -euo pipefail
cd "$(dirname "$0")/.."

ALLOWED="src/lib/payments/bog-env.ts"
fail=0

# Any bog.ge host in a code path, other than the resolver itself.
offenders=$(grep -rn --include='*.ts' --include='*.tsx' -E "https://[a-z0-9.-]*bog\.ge" src \
  | grep -v "^${ALLOWED}:" \
  | grep -vE "^[^:]+:[0-9]+: *\*" \
  | grep -vE "^[^:]+:[0-9]+: *//" || true)

if [ -n "$offenders" ]; then
  echo "A BoG hostname outside ${ALLOWED}:"
  echo "$offenders"
  echo
  echo "Add it to hostsFor() in ${ALLOWED} instead — both environments, together."
  fail=1
fi

# The resolver must still name all three sandbox hosts.
for h in oauth2-sandbox.bog.ge api-sandbox.bog.ge payment-sandbox.bog.ge; do
  grep -q "$h" "$ALLOWED" || { echo "missing sandbox host in ${ALLOWED}: $h"; fail=1; }
done
for h in oauth2.bog.ge api.bog.ge payment.bog.ge; do
  grep -q "\"https://${h}/\|${h}\"" "$ALLOWED" || { echo "missing live host in ${ALLOWED}: $h"; fail=1; }
done

# And the retired claim must not come back in prose either. Markdown emphasis
# is stripped first: the original sentence read "sandbox is **not a different
# host**", which slipped past a regex written without the asterisks in mind.
if grep -rhoiE ".{0,20}sandbox is[^.]{0,60}" \
     --include='*.ts' --include='*.tsx' --include='*.md' src PAYMENTS.md 2>/dev/null \
   | tr -d '*_`' \
   | grep -iE "sandbox is (not a different|the same)" | grep -q .; then
  echo "A comment still claims sandbox shares the live host — it does not."
  fail=1
fi

[ "$fail" -eq 0 ] && echo "bog-one-host: ok"
exit "$fail"
