# Architecture

The application uses Next.js App Router with separate storefront and administration root layouts. Public routes are localized under `src/app/[lang]/`, with Georgian (`ka`) as the default and English (`en`) as the second language.

| Layer | Location | Responsibility |
| --- | --- | --- |
| Storefront | `src/app/[lang]/` | Catalogue, search, cart, checkout, accounts, content |
| Admin | `src/app/admin/` | Products, categories, pricing, stock, orders, finance, staff |
| APIs | `src/app/api/` | Server validation, imports, synchronization, checkout, callbacks |
| Domain services | `src/lib/` | Availability, pricing, catalogue, permissions, payments, integrations |
| Data | `supabase/migrations/` | Constraints, views, functions and access policies |

Public catalogue reads use server-side PostgREST calls (`src/lib/supabase.ts`) with caching and revalidation. Administrative access uses a server-only service-role client (`src/lib/admin-db.ts`); callers must enforce permissions. Authentication uses Supabase SSR/Auth with separate staff and customer session cookies and mandatory active staff authorization. See [roles](ROLES.md).

Product identity, published pricing and physical stock have separate sources of authority. The ERP mirror provides inventory information through read-only queries; website reservations and order operations are maintained in the website database. Checkout receives SKUs, quantities and contact details; database functions calculate published prices and order totals. Bank of Georgia card integration is optional and controlled by credentials and a database setting. See [ERP](ERP.md), [authority](AUTHORITY.md) and [payments](PAYMENTS.md).

Vercel Blob is used for media storage. Email and SMS depend on external provider configuration. The repository alone does not establish whether those services are enabled in production.

SEO uses localized metadata, sitemap and robots rules. Indexing is gated by `ALLOW_INDEXING` and a confirmed `NEXT_PUBLIC_SITE_URL`.
