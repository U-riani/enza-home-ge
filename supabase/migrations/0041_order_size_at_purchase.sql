-- =====================================================================
-- 0041 — WHICH SIZE WAS BOUGHT
-- Enza Home Georgia · owner's request, 2026-12-02
--
-- A size family is already built and live: each size is its own product with
-- its own SKU, its own published price and its own stock, linked to its
-- siblings by `products.variant_group` (0029), and the product page draws a
-- „ზომა" row that navigates between them. Verified on production —
-- „SOVENE საწოლი თავსაყრდენით" offers 120x200, 140x200 and 180x200, and the
-- basket therefore holds the exact SKU the customer picked.
--
-- 🔴 WHAT THE ORDER DID NOT KEEP. `order_items` snapshots everything „as it
-- was at purchase time" — the SKU, the name, the price, the colour — and had
-- no column for the size. It survived only when the product's NAME happened
-- to contain it („… 140x200"), which is true of the bed above and false of
-- the case the owner asked about: a mattress whose name is just „მატრასი"
-- and whose size lives in `products.size`. That order would say which SKU was
-- bought and never say 160x200.
--
-- 🔴 A TRIGGER, NOT A REWRITE OF `place_order`. The size is a fact about the
-- product, not something the browser sends, so it is read here from the row
-- itself — and doing it on insert covers every path that creates a line: the
-- checkout, the admin order editor, and anything added later. The alternative
-- was to copy the 110-line `place_order` (0019) to add one column to one
-- select, in a function that takes payment.
--
-- 🔴 AND IT READS THE CORRECTED SIZE. `admin_overrides` holds what a person
-- typed in the panel and it wins on the storefront, so it is what the
-- customer was looking at when they chose. Snapshotting `products.size`
-- alone would record a size the shop never showed.
-- =====================================================================

alter table public.order_items
  add column if not exists size_at_purchase text;

comment on column public.order_items.size_at_purchase is
  'The size of the product as the shop showed it when the order was placed — the hand correction if there is one, otherwise products.size. NULL for a product that has no size, which is most of the catalogue. Filled by the order_items_fill_size trigger, never by the browser.';

create or replace function public.order_items_fill_size()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- an explicit value wins, so an admin correcting a historical line is not
  -- overwritten by today's catalogue
  if new.size_at_purchase is null and new.product_id is not null then
    select coalesce(
             nullif(btrim(p.admin_overrides->'size'->>'value'), ''),
             nullif(btrim(p.size), ''))
      into new.size_at_purchase
      from public.products p
     where p.id = new.product_id;
  end if;
  return new;
end;
$$;

comment on function public.order_items_fill_size() is
  'Copies the product''s size onto an order line as it is created, so an order says which size was bought even when the product name does not carry it.';

drop trigger if exists order_items_fill_size on public.order_items;
create trigger order_items_fill_size
  before insert on public.order_items
  for each row execute function public.order_items_fill_size();

-- ---------------------------------------------------------------------
-- 4. …and into the export the sales team reads
--
-- 🔴 APPENDED AT THE END, because `create or replace view` may only ADD
-- columns — every other line below is 0037's definition, unchanged. The
-- fulfilment sheet is where a size matters most: „მატრასი × 1" is not an
-- instruction anybody can act on.
-- ---------------------------------------------------------------------
create or replace view public.v_order_items_priced
  with (security_invoker = true) as
select
  oi.id,
  oi.order_id,
  o.order_number,
  o.status                    as order_status,
  oi.sku_at_purchase,
  oi.product_name_at_purchase,
  oi.apex_product_code,
  oi.colour,
  oi.quantity,
  oi.unit_price_at_purchase   as original_unit_price,
  oi.agreed_unit_price,
  coalesce(oi.agreed_unit_price, oi.unit_price_at_purchase) as effective_unit_price,
  -- positive when the customer pays less, negative when more: the sign is the
  -- direction of the concession, which is what a report is looking for
  round((oi.unit_price_at_purchase
         - coalesce(oi.agreed_unit_price, oi.unit_price_at_purchase)) * oi.quantity, 2)
                              as discount_amount,
  case when oi.unit_price_at_purchase > 0 then
    round((oi.unit_price_at_purchase
           - coalesce(oi.agreed_unit_price, oi.unit_price_at_purchase))
          / oi.unit_price_at_purchase * 100, 2)
  end                         as discount_percent,
  oi.line_total,
  oi.status,
  oi.agreed_price_at,
  oi.agreed_price_by,
  oi.agreed_price_reason,
  oi.created_at,
  oi.size_at_purchase
from public.order_items oi
join public.orders o on o.id = oi.order_id;
