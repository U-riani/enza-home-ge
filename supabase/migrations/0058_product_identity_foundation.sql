-- Phase 3.3.2: additive business identity fields. No automatic data migration.
-- SKU and existing barcode remain untouched until the reviewed cutover.
begin;
alter table public.products
  add column artic text,
  add column grouping_code text,
  add constraint products_artic_valid check (artic is null or (artic=btrim(artic) and length(artic) between 1 and 200)),
  add constraint products_grouping_code_valid check (grouping_code is null or (grouping_code=btrim(grouping_code) and length(grouping_code) between 1 and 200));
create index products_artic_idx on public.products(artic) where artic is not null;
create index products_grouping_code_idx on public.products(grouping_code) where grouping_code is not null;
comment on column public.products.barcode is 'Commercial product barcode; future replacement for legacy SKU. Do not assume it is a physical ERP component barcode.';
comment on column public.products.artic is 'Commercial composition code, corresponding to ERP internal_code. Not unique and not automatic approval.';
comment on column public.products.grouping_code is 'Optional future grouping code, corresponding to ERP secondary_barcode. Not unique.';
comment on column public.products.sku is 'Legacy compatibility identifier pending reviewed migration; not a new business code.';

-- Local operator-only transition plan. All matching is exact text.
-- Only one uniquely matching ERP barcode with no conflicting signals is eligible.
create view public.v_product_identity_transition with (security_invoker=true) as
with erp_barcodes as (
  select barcode,count(*)::integer as n,
    case when count(*)=1 then min(product_id) end as product_id,
    case when count(*)=1 then min(internal_code) end as artic_candidate,
    case when count(*)=1 then min(secondary_barcode) end as grouping_candidate
  from public.enza_products where barcode is not null and btrim(barcode)<>'' group by barcode
), erp_artics as (
  select internal_code,count(*)::integer as n from public.enza_products
  where internal_code is not null and btrim(internal_code)<>'' group by internal_code
), sku_normalized as (
  select btrim(sku) as code,count(*) as n from public.products group by btrim(sku)
)
select p.id as product_id,p.sku as legacy_sku,p.barcode,p.artic,p.grouping_code,p.apex_product_code,
  coalesce(e.n,0) as erp_barcode_matches,coalesce(a.n,0) as erp_artic_matches,
  e.product_id as candidate_erp_id,e.artic_candidate,e.grouping_candidate,
  case
    when p.sku<>btrim(p.sku) or btrim(p.sku)='' or length(p.sku)>200 then 'invalid_legacy_code'
    when sn.n>1 then 'normalized_sku_collision'
    when p.barcode is not null and p.barcode<>p.sku then 'existing_barcode_conflict'
    when exists(select 1 from public.products other where other.id<>p.id and btrim(other.barcode)=p.sku) then 'barcode_owned_by_other_product'
    when p.barcode=p.sku then 'already_equal'
    when coalesce(e.n,0)>1 then 'ambiguous_erp_barcode'
    when coalesce(e.n,0)=0 and coalesce(a.n,0)>0 then 'artic_only'
    when coalesce(e.n,0)=0 then 'no_erp_match'
    when coalesce(a.n,0)>0 then 'barcode_and_artic_match'
    when p.apex_product_code is not null and p.apex_product_code is distinct from e.product_id then 'erp_link_conflict'
    else 'eligible_barcode_backfill'
  end as status
from public.products p
left join erp_barcodes e on e.barcode=p.sku
left join erp_artics a on a.internal_code=p.sku
join sku_normalized sn on sn.code=btrim(p.sku);
revoke all on public.v_product_identity_transition from public,anon,authenticated,service_role;
commit;
