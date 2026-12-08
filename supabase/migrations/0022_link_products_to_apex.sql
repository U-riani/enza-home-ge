-- =====================================================================
-- 0022 — writing the §10 product link from the daily sync
-- Enza Home Georgia · specification §10, §17, §39
--
-- The link itself was first applied by hand (`supabase/checks/apply_erp_links.py`,
-- 2,372 products). This is the same write, as a function the daily cron can
-- call: new ERP products appear over time, and a link that only a person can
-- create is a link that stops being made.
--
-- IT ONLY EVER FILLS A BLANK. A product already carrying a different
-- `apex_product_code` is left exactly as it is — re-pointing a live product at
-- another ERP record would silently move its stock, and `products_apex_product_code_key`
-- is unique, so a batch doing it would fail half way through and leave the rest
-- unwritten. The caller reports those as conflicts for a person to look at.
--
-- One audit row per run, not per product (§39): 2,372 rows saying "a code was
-- filled in" would bury the entries someone actually needs to read.
-- =====================================================================

create or replace function public.link_products_to_apex(p_links jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_written  integer := 0;
  v_skipped  integer := 0;
begin
  if jsonb_typeof(p_links) <> 'array' then
    raise exception 'LINKS_NOT_AN_ARRAY' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_links) = 0 then
    return jsonb_build_object('written', 0, 'skipped', 0);
  end if;

  with incoming as (
    select nullif(btrim(x->>'sku'), '')               as sku,
           nullif(btrim(x->>'apex_product_code'), '') as apex_product_code
      from jsonb_array_elements(p_links) x
  ), written as (
    update public.products p
       set apex_product_code = i.apex_product_code
      from incoming i
     where p.sku = i.sku
       -- only a blank is filled; an existing code is never moved
       and p.apex_product_code is null
       and i.apex_product_code is not null
       -- and never onto a code another product already holds
       and not exists (
         select 1 from public.products other
          where other.apex_product_code = i.apex_product_code
            and other.id <> p.id)
    returning p.id
  )
  select count(*) into v_written from written;

  select count(*) - v_written into v_skipped
    from jsonb_array_elements(p_links);

  insert into public.audit_log
    (entity_type, entity_id, action, field, old_value, new_value, changed_by, reason)
  values ('integration', 'apex-link', 'LINK', 'apex_product_code',
          null, v_written::text || ' filled', 'cron',
          'ERP product link (§10) — ' || v_skipped::text || ' left as they were');

  return jsonb_build_object('written', v_written, 'skipped', v_skipped);
end;
$$;

comment on function public.link_products_to_apex(jsonb) is
  'Fills products.apex_product_code from the ERP export (§10). Never moves an existing code; one audit row per run.';
