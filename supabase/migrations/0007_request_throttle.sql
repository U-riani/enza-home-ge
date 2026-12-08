-- =====================================================================
-- 0007 — RATE LIMITING FOR THE PUBLIC REQUEST FORM
-- Enza Home Georgia · Step 0, part 2
--
-- `special_order_requests` accepted an insert from the public key with no
-- limit whatsoever: anyone could fill the sales team's queue with junk
-- faster than they could delete it.
--
-- Counting in the web app would not work. Each request can land on a
-- different serverless instance with its own empty memory, so a per-process
-- counter limits nothing. The only place that sees every request is the
-- database, so the limit lives here.
--
-- The public key no longer inserts directly at all. Its one way in is
-- `submit_sales_request()`, which enforces the quota, generates the
-- reference, and inserts as the function's owner. The INSERT policy from
-- 0006 is withdrawn: a caller cannot write a row the function would not
-- have written.
--
-- PRIVACY. The caller's IP is used to count and is NEVER stored. The
-- function hashes it with a secret that lives in a table only it can read,
-- so what is kept identifies repeat submissions without identifying a
-- person — and the raw address is gone before the row is written.
-- =====================================================================

alter table public.special_order_requests
  add column if not exists ip_hash text;

create index if not exists sales_requests_ip_idx
  on public.special_order_requests (ip_hash, created_at desc);

-- ---------------------------------------------------------------------
-- the hashing secret — readable by nothing except a definer function
-- ---------------------------------------------------------------------
create table public.request_secrets (
  id     boolean primary key default true,
  salt   text    not null,
  constraint request_secrets_single_row check (id)
);

alter table public.request_secrets enable row level security;
-- deliberately no policy: anon and authenticated cannot read this at all

insert into public.request_secrets (salt)
values (encode(gen_random_bytes(32), 'hex'));

comment on table public.request_secrets is
  'Salt for hashing submitter IPs. No RLS policy on purpose — only SECURITY DEFINER functions may read it.';

-- ---------------------------------------------------------------------
-- the one way a visitor may create a request
-- ---------------------------------------------------------------------
create or replace function public.submit_sales_request(p jsonb, p_ip text)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_salt     text;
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

  insert into public.special_order_requests (
    reference, kind, product_id, items, full_name, phone, email, comment,
    availability_state, lead_time, price_known, total_price, source_url, ip_hash
  ) values (
    v_ref,
    coalesce(p->>'kind', 'PRODUCT'),
    nullif(p->>'product_id', '')::uuid,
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

comment on function public.submit_sales_request(jsonb, text) is
  'The only path by which the public key may file a request. Enforces the quota, hashes the IP, never stores it.';

revoke all on function public.submit_sales_request(jsonb, text) from public;
grant execute on function public.submit_sales_request(jsonb, text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- with the function in place, the public key keeps no direct write at all
-- ---------------------------------------------------------------------
drop policy if exists sales_requests_public_insert on public.special_order_requests;
