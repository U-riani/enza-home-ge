-- =====================================================================
-- 0026 — A REQUEST REMEMBERS WHICH PRODUCT IT IS ABOUT
-- Enza Home Georgia · specification §30
--
-- `special_order_requests.product_id` has been NULL on every row ever
-- written. The column is in the table from day one and the browser helper
-- even accepts a `productId` — it simply never puts it in the request body,
-- so the designed link from a callback request to the catalogue row has
-- never existed. Proven on 2026-10-22 by the first request this site has
-- ever received (`EH-4K5XHR`, since deleted): `product_id` null.
--
-- The consequence is not a broken page, it is a question the owner cannot
-- ask: WHICH PRODUCTS ARE REQUESTED MOST. That is the whole point of
-- collecting these — §30 is how an empty shelf becomes a re-order.
--
-- This is 0007's function, unchanged except for that: the quota, the
-- 90-second duplicate collapse, the IP hashing and the reference alphabet
-- are copied verbatim rather than retyped, because rewriting a working
-- function from memory is how a rule quietly disappears.
--
-- Nothing is backfilled: there are no rows. A future one with no match
-- stays null rather than failing.
-- =====================================================================

create or replace function public.submit_sales_request(p jsonb, p_ip text)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_salt     text;
  v_product  uuid;
  v_ip_hash  text;
  v_recent   integer;
  v_daily    integer;
  v_existing text;
  v_ref      text;
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  select salt into v_salt from public.request_secrets limit 1;

  -- an absent address is hashed as the empty string: those submissions then
  -- share one bucket, which throttles them together rather than not at all
  v_ip_hash := md5(coalesce(p_ip, '') || v_salt);

  -- A double-clicked form is not a second request. The ITEMS have to match
  -- as well as the phone: the same person asking about a second product a
  -- moment later is a real second request, and returning the first
  -- reference for it would hide one of them from the sales team.
  select reference into v_existing
    from public.special_order_requests
   where ip_hash = v_ip_hash
     and phone = (p->>'phone')
     and items = coalesce(p->'items', '[]'::jsonb)
     and created_at > now() - interval '90 seconds'
   order by created_at desc
   limit 1;
  if v_existing is not null then
    return v_existing;
  end if;

  select count(*) into v_recent
    from public.special_order_requests
   where ip_hash = v_ip_hash and created_at > now() - interval '1 hour';
  if v_recent >= 5 then
    raise exception 'RATE_LIMITED' using errcode = 'P0001';
  end if;

  select count(*) into v_daily
    from public.special_order_requests
   where ip_hash = v_ip_hash and created_at > now() - interval '24 hours';
  if v_daily >= 20 then
    raise exception 'RATE_LIMITED' using errcode = 'P0001';
  end if;

  -- a reference is read aloud on the phone, so it carries no 0/O or 1/I
  loop
    v_ref := 'EH-' || (
      select string_agg(substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::int, 1), '')
        from generate_series(1, 6)
    );
    exit when not exists (select 1 from public.special_order_requests where reference = v_ref);
  end loop;

  -- WHICH PRODUCT THIS IS ABOUT.
  --
  -- The column existed from the first day and was never filled: the browser
  -- helper takes a `productId` and then does not put it in the request body,
  -- so every row since has carried null and the owner cannot ask which
  -- products are requested most — the question §30 exists to answer.
  --
  -- It is DERIVED here rather than taken from the caller. On the client
  -- `product.id` is the URL slug, not this uuid, so a well-meaning fix that
  -- posted it would make every request fail on the cast; and a foreign key
  -- handed in by a browser is worth nothing anyway. The SKU in the snapshot
  -- is what the customer actually saw.
  --
  -- A basket keeps null, as the table's own comment says. A SKU that no
  -- longer exists also keeps null — the request is still recorded, because
  -- losing a customer's callback over a missing join would be the worse bug.
  if (p->>'product_id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    v_product := (p->>'product_id')::uuid;
  elsif coalesce(p->>'kind', 'PRODUCT') = 'PRODUCT'
        and jsonb_array_length(coalesce(p->'items', '[]'::jsonb)) = 1 then
    -- matched as text, exactly: a sku is an identifier, never a number
    select id into v_product
      from public.products
     where sku = btrim(coalesce(p->'items'->0->>'sku', ''))
     limit 1;
  end if;

  insert into public.special_order_requests (
    reference, kind, product_id, items, full_name, phone, email, comment,
    availability_state, lead_time, price_known, total_price, source_url, ip_hash
  ) values (
    v_ref,
    coalesce(p->>'kind', 'PRODUCT'),
    v_product,
    coalesce(p->'items', '[]'::jsonb),
    p->>'full_name',
    p->>'phone',
    nullif(p->>'email', ''),
    nullif(p->>'comment', ''),
    nullif(p->>'availability_state', ''),
    nullif(p->>'lead_time', ''),
    coalesce((p->>'price_known')::boolean, false),
    nullif(p->>'total_price', '')::numeric,
    nullif(p->>'source_url', ''),
    v_ip_hash
  );

  return v_ref;
end;
$$;
