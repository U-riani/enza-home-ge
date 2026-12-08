#!/usr/bin/env bash
# A client component cannot read a server environment variable.
#
# 🔴 FOUND IN THE BOG WIRING, from the built bundle rather than by reading the
# source: `payment-methods.ts` read `process.env.PAYMENT_PROVIDER`, and the
# footer and the product tab that call it are client components. Next gives the
# browser only `NEXT_PUBLIC_*`, so the emitted chunk contained
# `(e.PAYMENT_PROVIDER ?? "")` against an environment that will never hold it.
# `PAYMENT_PROVIDER=bog` would have rendered a card on the server, cash in the
# browser, and settled on cash after hydration — a switch that could not work,
# and silence either way.
#
# A server decision reaches the client as a PROP or through context, never
# through `process.env`. (The same rule the seeded stock figure had to learn.)
set -uo pipefail
cd "$(dirname "$0")/.."

# a comment that NAMES the variable is documentation, not a read — the notes
# explaining this very rule must not trip it
drop_comments() { grep -vE '(^|:)[0-9]+: *(\*|//|#|/\*)'; }

bad=0
# every file that is itself a client component, plus the modules they import
# that are not marked server-only — checked directly, since a transitive
# import graph is not worth maintaining for one rule
while IFS= read -r f; do
  head -3 "$f" | grep -q '"use client"' || continue
  hits=$(grep -nE 'process\.env\.[A-Z_]+' "$f" | grep -vE 'process\.env\.NEXT_PUBLIC_' | drop_comments || true)
  if [ -n "$hits" ]; then
    echo "  $f reads a server variable in a client component:"
    echo "$hits" | sed 's/^/    /'
    bad=$((bad + 1))
  fi
done < <(find src -name '*.tsx' -o -name '*.ts' | sort)

# a module without "use client" but imported BY one is the subtler case: it is
# bundled for the browser too. `server-only` is what makes that impossible, so
# any module that reads a non-public variable must either be server-only or
# take the value as an argument.
while IFS= read -r f; do
  head -3 "$f" | grep -q '"use client"' && continue
  grep -q 'import "server-only"' "$f" && continue
  hits=$(grep -nE 'process\.env\.[A-Z_]+' "$f" | grep -vE 'process\.env\.NEXT_PUBLIC_|process\.env as|process\.env\)' | drop_comments || true)
  [ -z "$hits" ] && continue
  # a file under app/ that is not a client component is a server file
  case "$f" in src/app/*) continue;; esac
  echo "  $f reads a server variable and is not server-only:"
  echo "$hits" | sed 's/^/    /'
  echo "    (add 'import \"server-only\"', or take the value as an argument)"
  bad=$((bad + 1))
done < <(find src/lib src/components -name '*.ts' -o -name '*.tsx' | sort)

if [ "$bad" -gt 0 ]; then
  echo "  $bad file(s) would read undefined in the browser"
  exit 1
fi
echo "  no client code reads a server-only variable"
