-- =====================================================================
-- 0035 — CONSENT TO NOTIFICATIONS, REQUIRED AT REGISTRATION
-- Enza Home Georgia · owner's request, 2026-11-14
--
-- The registration form must ask for consent to be sent notifications, and
-- must not let the registration finish without it.
--
-- 🔴 A CONSENT THAT IS NOT RECORDED IS NOT A CONSENT. A ticked box that
-- disappears when the page closes proves nothing the day somebody asks who
-- agreed to what. So this stores three things on the customer: WHEN they
-- agreed, WHICH wording they agreed to, and (by keeping the wording version
-- rather than a bare boolean) the ability to tell a later change of text from
-- the original agreement.
--
-- 🔴 AND IT IS ENFORCED WHERE THE BROWSER CANNOT BE BYPASSED. The sign-up
-- call goes from the browser straight to Supabase Auth, so a disabled button
-- is a courtesy and nothing more: anybody can post the same request without
-- it. `handle_new_user` is the one place every account passes through, and it
-- now REFUSES an e-mail/password registration that carries no consent. The
-- auth user is not created, because the trigger runs inside that insert's own
-- transaction.
--
-- THE REFUSAL IS DELIBERATELY NARROW, because this trigger fires for every
-- account the project will ever create:
--
--   · an e-mail/password registration from the website — must consent;
--   · a STAFF account (`staff: true` in the metadata, created by the owner in
--     the admin panel) — not a customer, never asked, never refused. Without
--     this exception, migration 0020's staff screen would stop working;
--   · Google or Facebook — the consent cannot travel through an OAuth
--     redirect, so those accounts are created and the consent is recorded as
--     missing rather than the sign-in failing. Both providers are switched
--     off on this project today (`NEXT_PUBLIC_AUTH_PROVIDERS` is empty), and
--     when they are turned on the form must ask before it redirects.
--
-- Existing customers are left with a NULL consent — they registered before
-- the question existed, and back-filling a date they never agreed on would be
-- inventing a record.
-- =====================================================================

alter table public.customers
  add column if not exists notifications_consent_at   timestamptz,
  add column if not exists notifications_consent_text text;

comment on column public.customers.notifications_consent_at is
  'When this customer agreed to be sent notifications (owner''s request 2026-11-14). NULL for accounts created before the question existed, and for OAuth sign-ins, which cannot carry the answer.';
comment on column public.customers.notifications_consent_text is
  'The identifier of the wording they agreed to (e.g. ''notify-v1''), so a later change of text is distinguishable from the original consent.';

create index if not exists customers_consent_idx
  on public.customers (notifications_consent_at);

-- ---------------------------------------------------------------------
-- 0008's trigger, with the consent read and required
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_consent text := new.raw_user_meta_data->>'notifications_consent';
  v_text    text := nullif(new.raw_user_meta_data->>'notifications_consent_text', '');
  v_staff   boolean := coalesce(new.raw_user_meta_data->>'staff', '') = 'true';
  v_email   boolean := coalesce(new.raw_app_meta_data->>'provider', '') = 'email';
begin
  /**
   * The registration the owner asked about: e-mail and password, from the
   * website, by somebody who is not being added as staff.
   *
   * `using errcode` and a named message, so the form can tell this apart from
   * „that address is taken" and say something useful instead of showing a
   * database error to a customer.
   */
  if v_email and not v_staff and v_consent is distinct from 'true' then
    raise exception 'NOTIFICATIONS_CONSENT_REQUIRED' using errcode = 'P0001';
  end if;

  insert into public.customers (
    id, first_name, last_name,
    notifications_consent_at, notifications_consent_text
  )
  values (
    new.id,
    nullif(new.raw_user_meta_data->>'first_name', ''),
    nullif(new.raw_user_meta_data->>'last_name', ''),
    case when v_consent = 'true' then now() else null end,
    case when v_consent = 'true' then coalesce(v_text, 'notify-v1') else null end
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

comment on function public.handle_new_user() is
  'Creates the customer profile with the login, and refuses an e-mail/password registration that carries no notification consent (owner''s request 2026-11-14). Staff accounts and OAuth sign-ins are exempt — see 0035.';
