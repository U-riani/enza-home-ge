#!/bin/bash
# Every Vercel Blob call names its credential.
#
# 🔴 WHY: the SDK resolves credentials in the order
#     explicit `token` → OIDC (`VERCEL_OIDC_TOKEN` + `BLOB_STORE_ID`)
#     → `BLOB_READ_WRITE_TOKEN`
# and on Vercel both OIDC pieces exist. So a `get()` with no token
# authenticated as OIDC and answered 400 Bad Request, while `put()` — which
# never consults OIDC — kept working with the store's own token. Uploads
# succeeded and nothing could be read back, which is how the owner found it.
#
# Proven by experiment: with BLOB_STORE_ID set, the same read took a
# different path and hit a different store entirely.
cd "$(dirname "$0")/.." || exit 1

misses=0
while IFS= read -r file; do
  # every call in the file must be followed, within 6 lines, by a token
  while IFS= read -r hit; do
    num=${hit%%:*}
    if ! sed -n "${num},$((num + 6))p" "$file" | grep -q "token"; then
      echo "  $file:$num — this blob call does not name its credential"
      misses=$((misses + 1))
    fi
  done < <(grep -n "await \(get\|put\|list\|head\|del\)(\|handleUpload({" "$file")
done < <(grep -rl "from \"@vercel/blob\"\|from \"@vercel/blob/client\"" src --include="*.ts" | grep -v "components/")

if [ "$misses" -gt 0 ]; then
  echo "  pass token: process.env.BLOB_READ_WRITE_TOKEN — or the SDK may use OIDC instead"
  exit 1
fi
echo "  every server-side blob call names its credential"
