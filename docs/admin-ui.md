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

## Phase II — Core catalogue management

- Product finder: cover images for the current page only, existing URL-based
  filters plus visibility and text-override filters, summary counts, and
  back links preserving filter and page state. Hidden includes inactive;
  the table distinguishes them. Read failures remain explicit.
- Product editor: five tabs, persistent mounted forms, imported value
  disclosure, per-field save/restore, existing visibility, photo, colour,
  category, size and translation operations.
- Categories: searchable two-level tree, selected detail panel, modal create,
  move and delete confirmation. The existing API and restrictions remain.
- Variant groups: searchable collapsible groups, separate suggestions tab,
  confirmation before autogroup execution.

Run `npm run test:admin-ui`, `npx tsx --tsconfig tsconfig.json tests/product-finder.test.ts`,
`npx tsc --noEmit`, then test the four routes as an authorized user.
Verify manual covers and imported fallback, filters/back navigation, saving
and restoring fields, switching tabs with drafts, moving/deleting categories,
attaching/detaching variant members, and automatic grouping preview/confirm.
Test mutations using disposable or staging data.

## Phase III — Import and data management

- Product Master: coverage cards, recent batches table and import tab with
  upload/check/confirm/result stages. Cancellation checks the API result.
- Bulk: shared dropzone, filterable paginated preview, problem rows, explicit
  cancel and result. Batch writes remain non-atomic; after an interrupted
  apply, upload and check the file again before retrying.
- Pricing: default list, modal correction with the existing validation and
  confirmation, dedicated import/history view, rollback confirmation. Leaving
  the import view discards its unpublished browser preview. Missing active
  prices block import preview rather than showing an invented baseline.
- ERP coverage: coverage chart, priority groups and full paginated results.
  A failed published-price read is now an error rather than classifying every
  unlinked visible product as unpriced.

No migration or mutation API change. Test all four pages with staging data,
especially cancel, failed import reads, partial/full import, manual price
correction, rollback and coverage group/export consistency.

## Phase IV — Content management

- Campaigns: list, search and date/enable-state filters, create/edit drawer,
  settings and history tabs. Read-only permissions are reflected in controls.
  Campaign state is a display calculation, not a change to the storefront rules.
- Media: banners vs product-photo import tabs, desktop/mobile pairs based on
  permanent slot keys, image previews, upload progress and restore confirmation.
  Banner mutation controls are disabled when storage cannot be read/configured.
  Product photo spreadsheet import retains its independent database workflow.
- Product photo import: paginated validation preview, filters, cancel, result.
  Recheck after an interrupted batch; writes are not atomic across chunks.

No schema migrations or mutation API changes. Validate in staging:
create/edit campaign with each discount type, date windows, placements,
settings and history; paired media upload, preview, original restoration,
storage failure, spreadsheet photo preview/apply and errors.

### Media category navigation refinement

Replaced banner/slider accordions with a horizontal category menu. The first
registry group (main slider) is selected initially. Only the selected category
is visible; mounted panels retain in-progress uploads and preview state. The
primary media tabs, permanent slot keys and mutation handlers are unchanged.

### Variant management refinement

Three top-level tabs replace the permanent automatic grouping card. Existing
groups and suggestions each use a searchable, scrollable list and one selected
detail panel; existing groups can be filtered by the current duplicate/price
warnings. Selection is retained across refreshes when the group remains
visible; otherwise the first matching group is selected. Detach and suggestion
confirmation use dialogs. Automatic grouping retains its dry-run and
confirmation actions. API payloads, permission checks, warning thresholds and
storefront grouping logic are unchanged.
