#!/usr/bin/env bash
# One place decides whether SMS is configured.
#
# 🔴 THE DEFECT THIS GUARDS. `src/lib/sms.ts` read SMS_API_KEY/SMS_SENDER and
# `admin/launch/page.tsx` read the same two names again. Production had
# GOSMS_API_KEY/SENDER_NAME. Both files agreed, both were wrong, and the shop
# reported „SMS not configured" while holding a paid gateway. A second reader
# is how that happens, so there is allowed to be only one.
set -uo pipefail
cd "$(dirname "$0")/.."

hits=$(grep -rn --include='*.ts' --include='*.tsx' \
  -E 'process\.env\.(SMS_[A-Z_]+|GOSMS_API_KEY|SENDER_NAME)' src \
  | grep -v '^src/lib/sms-config.ts:' || true)

if [ -n "$hits" ]; then
  echo "sms-one-source: an SMS variable is read outside src/lib/sms-config.ts:"
  echo "$hits"
  echo
  echo "Use smsConfig()/smsReady()/smsAction() instead — that file knows every"
  echo "name a real provider hands out, and it is tested."
  exit 1
fi

echo "sms-one-source: ok — every SMS variable is read in src/lib/sms-config.ts"
