# Admin UI — Phase I

Scope: opt-in admin primitives under `src/components/admin/ui/`, CSS scoped to
the signed-in `.admin-ui` shell. Storefront CSS and navigation behavior are
not changed. Existing page APIs, permission checks and filter query strings
are unchanged. The products page adopts only header, export button, empty
state and pagination as a pilot; the list and edit form are Phase II.

## Use
- `primitives.tsx`: page header, cards, buttons (secondary by default),
  labeled inputs/selects/textarea, checkbox, search, toolbar, statistics,
  status, table, pagination, alerts, empty state and skeleton.
- `interactive.tsx`: native dialog/drawer (controlled open; use onDismiss to
  set open false), keyboard-operable tabs (stable unique IDs; panels remain
  mounted), and `useAdminToast()` in client components. The toast host is
  mounted once inside the authenticated shell. Toasts are dismissible and
  intentionally persistent so errors cannot vanish before being read.
- Use icon-only buttons with an explicit Georgian aria-label.
- Provide unique field IDs and descriptive table labels.
- Do not use presentation components to enforce permissions or validate data.
  Keep checks on the server. Do not mount data-changing actions merely by
  switching tabs. Keep form state and errors intact.
- Native dialogs use browser showModal/close, not a custom role="dialog"
  overlay. Verify focus restore, Escape and keyboard traversal in the browser.
- Keep destructive confirmation and publishing semantics from existing APIs.

## Verification
```powershell
npm run test:admin-ui
npx tsc --noEmit
npm run dev
```
Open /admin/products as an authorized staff account. Test search, existing
filters, pagination, Excel export, empty and failed-read cases, sticky menu
and narrow viewport. Check the public storefront remains visually unchanged.
Native overlay/tab keyboard behavior requires browser testing when adopted.
