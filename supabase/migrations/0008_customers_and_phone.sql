-- =====================================================================
-- 0008 — CUSTOMER ACCOUNTS AND PHONE VERIFICATION
-- Enza Home Georgia · specification §4 and §5
--
-- Until now `/account` was a disabled demo and `auth.users` was empty. This
-- adds the website side of a customer: the profile that belongs to a login,
-- the addresses they save, and the one-time codes that prove a phone number
-- is theirs.
--
-- The login itself is Supabase Auth (email/password, and Google/Facebook
-- once the owner registers those apps). `auth.users` stays Supabase's; this
-- schema only holds what the shop needs beside it.
--
-- PHONE VERIFICATION (§5):
--   · 4-digit code, as the specification asks
--   · valid 5 minutes, at most 5 guesses, 60-second resend cooldown
--   · the code is NEVER stored — only a salted hash of it
--   · changing the phone number clears the verification, so a verified flag
--     always refers to the number currently on the profile
--
-- Everything that touches codes goes through SECURITY DEFINER functions and
-- the tables carry no public policy at all: a visitor can neither read a
-- hash nor count how many attempts are left.
-- =====================================================================

-- ---------------------------------------------------------------------
-- the customer profile beside the login
-- ---------------------------------------------------------------------
create table public.customers (
  id         uuid primary key references auth.users(id) on delete cascade,
  first_name text,
  last_name  text,
  phone      text,
  /** set only by verify_phone_code(); never writable from the client */
  phone_verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint customers_first_name_len check (first_name is null or length(first_name) <= 80),
  constraint customers_last_name_len  check (last_name  is null or length(last_name)  <= 80),
  constraint customers_phone_len      check (phone      is null or length(phone) between 5 and 32)
);

comment on table public.customers is
  'Website profile for an authenticated customer. One row per auth.users row.';
comment on column public.customers.phone_verified_at is
  'Proof the number on this row was verified by SMS. Cleared automatically when the number changes.';

create trigger customers_touch
  before update on public.customers
  for each row execute function public.touch_updated_at();

-- A changed number is an unverified number. This is enforced here rather
-- than in the application so it holds however the row is updated.
create or replace function public.clear_phone_verification()
returns trigger
language plpgsql
as $$
begin
  -- Only when the caller changed the number and left the flag alone. The
  -- verification function changes both in one statement — clearing the flag
  -- there would undo the verification it had just granted.
  if new.phone is distinct from old.phone
     and new.phone_verified_at is not distinct from old.phone_verified_at then
    new.phone_verified_at := null;
  end if;
  return new;
end;
$$;

create trigger customers_phone_change
  before update of phone on public.customers
  for each row execute function public.clear_phone_verification();

alter table public.customers enable row level security;

create policy customers_self_select on public.customers
  for select to authenticated using (auth.uid() = id);

-- A customer may edit their own name and number, and nothing else: the
-- WITH CHECK keeps the row theirs, and the trigger above means writing a
-- new phone can only ever remove a verification, never grant one.
create policy customers_self_update on public.customers
  for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

-- RLS says WHICH rows; these grants say WHICH COLUMNS. Without them a
-- customer could simply write their own `phone_verified_at` and skip the SMS
-- entirely — the policy above would have allowed it, because a policy cannot
-- see which column is being written.
revoke all on public.customers from anon, authenticated;
grant select on public.customers to authenticated;
grant update (first_name, last_name, phone) on public.customers to authenticated;

-- ---------------------------------------------------------------------
-- a profile row appears with the login, whichever provider created it
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.customers (id, first_name, last_name)
  values (
    new.id,
    nullif(new.raw_user_meta_data->>'first_name', ''),
    nullif(new.raw_user_meta_data->>'last_name', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- saved addresses (§4, §46) — stored now, used by checkout later
-- ---------------------------------------------------------------------
create table public.customer_addresses (
  id          uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  label       text,
  recipient   text,
  phone       text,
  city        text,
  address     text not null,
  note        text,
  is_default  boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),

  constraint customer_address_len check (length(address) between 3 and 400)
);

create index customer_addresses_owner_idx on public.customer_addresses (customer_id);

create trigger customer_addresses_touch
  before update on public.customer_addresses
  for each row execute function public.touch_updated_at();

alter table public.customer_addresses enable row level security;

create policy addresses_self_all on public.customer_addresses
  for all to authenticated
  using (auth.uid() = customer_id)
  with check (auth.uid() = customer_id);

revoke all on public.customer_addresses from anon, authenticated;
grant select, insert, update, delete on public.customer_addresses to authenticated;

-- ---------------------------------------------------------------------
-- one-time codes
-- ---------------------------------------------------------------------
create table public.phone_verifications (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid references auth.users(id) on delete cascade,
  phone        text not null,
  /** md5(code || per-project salt) — the code itself is never stored */
  code_hash    text not null,
  expires_at   timestamptz not null,
  attempt_count integer not null default 0,
  consumed_at  timestamptz,
  ip_hash      text,
  created_at   timestamptz not null default now()
);

comment on table public.phone_verifications is
  'Short-lived SMS codes. No public policy: only SECURITY DEFINER functions may touch it.';

create index phone_verifications_lookup_idx
  on public.phone_verifications (phone, created_at desc);
create index phone_verifications_user_idx
  on public.phone_verifications (user_id, created_at desc);

alter table public.phone_verifications enable row level security;
-- deliberately no policy
