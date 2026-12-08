> Authorization handover notes. Verify current permissions in code and the target database; recovery SQL or migration commands require a separate approved maintenance procedure.

# WHO MAY DO WHAT IN THE ADMIN PANEL
ENZA HOME GEORGIA · established migration `0020`, narrowed on the owner's instruction 2026-11-13

## Single sign-in

The admin form accepts a username (the staff email) and password. Supabase
verifies credentials, and a server-only read of `public.staff` requires an
active staff row before any permission is granted. No shared-password mode
exists, even when the staff table is empty or unreadable. Staff and customer
sessions use separate cookies; storefront registration does not confer admin
access. Only OWNER may create and manage staff via `staff.manage`.

## Provisioning and recovery

Apply migration `0042_staff_auth_hardening.sql` on the intended database before
deploying the single-login code. It restricts staff management RPCs to the
service role. Provision an active OWNER before deployment using the operator
command in [Development](DEVELOPMENT.md).

To recover an existing owner, an authorized Supabase operator can run the
same command, which resets that owner's password and activates its staff row
if needed. Never disable every staff account as a recovery shortcut.
If the intended email already has an Auth account but no staff row, verify
the identity and reset the password via Authentication → Users, then use
the SQL editor to explicitly register the verified Auth UUID as OWNER with
`public.add_staff(uuid, email, name, 'OWNER', 'operator-bootstrap')`.
Do not link an unverified customer account or reuse a customer's password.
This is a privileged, deliberate maintenance operation.

## The four roles

| Role | Georgian | May open |
|---|---|---|
| `OWNER` | მფლობელი | everything, staff management included |
| `MANAGER` | მენეჯერი | everything except staff management — a manager cannot grant themselves the rest |
| `SALES` | გაყიდვები | **only** orders and finance, with write access |
| `VIEWER` | დამკვირვებელი | the same screens, read-only |

### What "only orders and finance" means — the owner's instruction, 2026-11-13

Six screens, and no others:

```
/admin/orders       /admin/order-items   /admin/requests
/admin/payments     /admin/returns       /admin/refunds
```

plus `/admin` itself, which is a landing page and shows each role only the
figures and cards it holds the permission to read.

Closed to both roles: the catalogue, the product editor, categories, size
groups, prices, ERP coverage, campaigns, site photographs, stock,
integrations, launch readiness, the customer directory and the change journal.

`SALES` and `VIEWER` previously carried `catalogue.view`, `pricing.view`,
`stock.view`, `customers.view` and `history.view` — read-only, but enough to
open the price list and the warehouse. Those are gone.

The contact details of the order being worked are still visible on the order
itself, because they are part of it. What is gone is the directory of every
customer.

## Where the rule is enforced — three places, all tested

1. `src/lib/admin-roles.ts` — the matrix, one list, diffable.
2. Every `src/app/admin/**/page.tsx` — `can(who.role, …)` or the screen
   refuses itself. The filtered navigation is a courtesy; a hidden link that
   still works is not a permission.
3. Every `src/app/api/admin/**/route.ts` — `requirePermission(…)` before it
   reads or writes protected data.

| Test | What it proves |
|---|---|
| `tests/admin-roles.test.ts` | the matrix says what it is meant to say |
| `tests/role-reach.test.ts` | read off the screen files: the six screens above are **exactly** the ones `SALES` and `VIEWER` can open, and no menu entry asks for a different permission than its screen |
| `tests/admin-guards.sh` | each protected screen and route handler checks a permission or staff identity |

## The consultant on an order — the owner's instruction, 2026-11-13

Two different facts, kept apart on purpose:

| | Question it answers | Where |
|---|---|---|
| `orders.consultant_email` / `_name` | **who is responsible** for this order | set on the order card, audited as `consultant` |
| `audit_log.changed_by` | **who performed** this one change | written by every panel write |

They are not the same person: a manager may move a status for a consultant who
is with a customer, and the sale still belongs to the consultant.

* The consultant must be an **active staff member**. The display name is read
  from the staff row inside `set_order_consultant`, never taken from the
  browser, so the column cannot fill with three spellings of one person.
* **A status move must name a consultant** — enforced in the database
  (`set_order_status`, migration `0032`), not only in the screen.
* …**unless no active staff exists**, which is a legacy database rule: there is nobody to choose. The admin application itself now requires an active account. `tests/order-consultant.test.ts` guards that clause specifically —
  if it is ever dropped, every status change on a shop that has not created its
  first account is refused.
* `/admin/history` shows both columns: „ვინ შეცვალა" (the account) and
  „კონსულტანტი" (the order's consultant **now**; the handover itself is its own
  row, `consultant: იყო → გახდა`).
* `v_consultant_orders` totals orders, completions, cancellations and value per
  consultant.

Apply and prove it with:

```bash
SUPABASE_ACCESS_TOKEN=… python3 supabase/checks/0032_apply_and_verify.py --apply
```

Run it **before** deploying: without the migration the consultant cannot be
saved, and the journal's new column is empty on every row.
