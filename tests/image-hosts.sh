#!/usr/bin/env bash
# Every image host this site hard-codes must actually resolve.
#
# 🔴 THE DEFECT THIS GUARDS. `be3232fe.cdn.akinoncloud.com` went NXDOMAIN and
# took the home page's world map with it. Nothing caught it: the build passed,
# 980 unit tests passed, 105 smoke checks passed, and the `img` carried
# `alt=""` with `aria-hidden`, so the browser drew no broken-image icon either.
# The section just looked like a layout bug, and it reached production.
#
# Every photograph on this site is hot-linked from someone else's CDN
# (see ASSETS.md), so this is not a one-off: it is the shape of the risk.
# A DNS lookup is cheap and is the one check that would have caught it.
set -euo pipefail
cd "$(dirname "$0")/.."

# 🔴 `next.config.ts` IS SCANNED TOO, AND IT IS THE FILE THAT MATTERS MOST.
# Every external image host has to be listed in its `remotePatterns` or
# `next/image` refuses the URL — so that file is where an image host is really
# declared, and until 2026-12-02 this guard did not read it. A host added
# there and nowhere else (as `p1-img-enza.sm.mncdn.com` was) could go NXDOMAIN
# with nothing to catch it, which is the exact defect described above.
# A `remotePatterns` entry writes the host in a field of its own —
# `{ protocol: "https", hostname: "…" }` — with no `https://` in front of it,
# so the URL pattern below cannot see it. Both forms are collected.
hosts=$( { grep -rhoE "https://[a-zA-Z0-9.-]+\.[a-z]{2,}" src --include='*.ts' --include='*.tsx' --include='*.css' 2>/dev/null \
             | sed -E 's|https://([^/]+).*|\1|'
           grep -hoE 'hostname:[[:space:]]*"[^"]+"' next.config.ts 2>/dev/null \
             | sed -E 's|.*"(.*)"|\1|' | grep -v '[*]'
         } | sort -u \
  | grep -vE '^(www\.)?(w3\.org|schema\.org|fonts\.(googleapis|gstatic)\.com|github\.com|vercel\.com|nextjs\.org|localhost)$')

fail=0
checked=0
for h in $hosts; do
  checked=$((checked + 1))
  if ! host "$h" >/dev/null 2>&1; then
    echo "DEAD HOST: $h"
    grep -rn "$h" src --include='*.ts' --include='*.tsx' --include='*.css' 2>/dev/null | grep -v '^\s*\*' | head -3
    fail=1
  fi
done

if [ "$fail" -eq 0 ]; then
  echo "image-hosts: ok — $checked hard-coded host(s), all resolve"
fi
exit "$fail"
