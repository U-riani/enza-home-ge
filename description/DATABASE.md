# Database

The website uses PostgreSQL through Supabase. The SQL migrations in `supabase/migrations/` are the authoritative schema definition. At the reviewed baseline, the sequence runs from `0001_catalogue_foundation.sql` through `0041_order_size_at_purchase.sql`. Migration presence does not prove application in any particular environment.

## Domains

Catalogue categories, products, images, attributes, pricing, requests, customers and phone verification, stock and reservations, orders, promotions and settings, payments, returns, refunds, staff roles, ERP synchronization, translations, variants and audit history.

## Development safeguards

- Use a separate development Supabase project and confirm its project reference before applying SQL.
- Review migrations in sequence and compare the target schema. Test with synthetic data and maintain a recovery plan.
- Preserve existing product slugs and URL mappings; distinguish SKU and ERP identity from customer-facing names.
- Do not replace row-level security or database constraints with frontend checks. Service-role operations bypass RLS and require server-side authorization.
- Preserve audit history, price publishing and reservations when changing data models.

`supabase/checks/` contains phase-specific validation and migration tools; some can write to a database when invoked with apply options. Review scripts and verify the target environment before execution. `supabase/seed/` contains historical seed material, not a verified production snapshot.
