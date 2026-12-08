#!/bin/bash
# The admin panel's two structural promises.
#
# MEASURED in the panel audit (2026-10-30): four API routes had no
# `requirePermission` and two screens had no `can()` — HTTP Basic was the only
# thing in front of them. That is invisible today, with one shared password,
# and becomes a real hole the moment staff accounts are switched on: a VIEWER
# could read every customer's phone number from /admin/requests.
#
# `/api/admin/session` is the one route that must NOT require a permission —
# it is the sign-in itself.
cd "$(dirname "$0")/.." || exit 1

misses=0
while IFS= read -r route; do
  case "$route" in */session/route.ts) continue ;; esac
  # the CALL, not the import: a file can import it and never use it.
  #
  # `permissionForImageKey(...)` is the one non-literal form allowed, and it is
  # named here rather than matched by a loose pattern: /api/admin/media/upload
  # issues tickets for two different kinds of picture — an editorial banner
  # (settings.write) and a product photograph (catalogue.edit) — so the
  # permission genuinely depends on the request. `upload-keys.ts` can only ever
  # return a Permission, and its answers are tested in tests/taxonomy.test.ts.
  # Any OTHER computed permission has to be argued for here before it passes.
  # `spec.permission` is the second non-literal form allowed, and like the
  # first it is named here rather than matched loosely. /api/admin/export
  # serves eleven different tables and each carries its own permission in the
  # `EXPORTS` registry — the same permission its screen checks, which
  # `tests/export-permissions.test.ts` asserts table by table, so an export can
  # never hand somebody a table they are not allowed to open.
  # `TEMPLATE_PERMISSION[kind]` is the third and last, on the same terms.
  # /api/admin/templates hands out the blank Excel sample for five different
  # imports, and each one is gated by the permission of the import it
  # describes; `tests/import-templates.test.ts` asserts every entry of that
  # map against the route that actually consumes the file.
  grep -qE 'requirePermission\(("[a-z.]+"|permissionForImageKey\(|spec\.permission\)|TEMPLATE_PERMISSION\[kind\])' "$route" \
    || { echo "  no permission check: $route"; misses=$((misses+1)); }
done < <(find src/app/api/admin -name "route.ts")

while IFS= read -r page; do
  grep -qE 'can\(who\.role|who\.mode === "locked"' "$page" \
    || { echo "  no permission check: $page"; misses=$((misses+1)); }
done < <(find src/app/admin -name "page.tsx")

if [ "$misses" -gt 0 ]; then
  echo "  $misses admin surface(s) rely on the shared password alone"
  exit 1
fi
echo "  every admin screen and route checks its own permission"
