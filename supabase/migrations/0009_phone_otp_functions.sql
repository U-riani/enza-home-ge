-- =====================================================================
-- 0009 — PHONE OTP FUNCTIONS
-- Enza Home Georgia · specification §5.3
--
-- The rules the specification asks for are enforced here, not in the web
-- app, for the same reason the request quota is: every serverless instance
-- has its own empty memory, and a limit that each instance counts on its
-- own is not a limit.
--
--   · 4-digit code, valid 5 minutes
--   · at most 5 guesses per code, then it is dead
--   · 60-second cooldown between sends
--   · at most 5 codes per hour per number, 10 per hour per address
--   · the code is returned ONCE, to the server that will send the SMS,
--     and only its salted hash is kept
--
-- WHO IS ASKING. Both functions use `auth.uid()` — the identity in the
-- caller's own token — and never a user id passed in as an argument.
-- Otherwise anyone holding the public key could have verified a phone
-- number against someone else's account.
-- =====================================================================

create or replace function public.request_phone_code(p_phone text, p_ip text)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user  uuid := auth.uid();
  v_salt  text;
  v_code  text;
  v_last  timestamptz;
  v_hour  integer;
  v_by_ip integer;
  v_phone text := btrim(p_phone);
begin
  if v_user is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if length(v_phone) < 5 or length(v_phone) > 32 then
    raise exception 'INVALID_PHONE' using errcode = 'P0001';
  end if;

  select salt into v_salt from public.request_secrets limit 1;

  -- §5.3 resend cooldown
  select max(created_at) into v_last
    from public.phone_verifications
   where phone = v_phone and user_id = v_user;
  if v_last is not null and v_last > now() - interval '60 seconds' then
    raise exception 'COOLDOWN' using errcode = 'P0001';
  end if;

  select count(*) into v_hour
    from public.phone_verifications
   where phone = v_phone and created_at > now() - interval '1 hour';
  if v_hour >= 5 then
    raise exception 'TOO_MANY_CODES' using errcode = 'P0001';
  end if;

  select count(*) into v_by_ip
    from public.phone_verifications
   where ip_hash = md5(coalesce(p_ip, '') || v_salt)
     and created_at > now() - interval '1 hour';
  if v_by_ip >= 10 then
    raise exception 'TOO_MANY_CODES' using errcode = 'P0001';
  end if;

  -- a previous unused code for this number stops working the moment a new
  -- one is sent, so only the latest code can ever be entered
  update public.phone_verifications
     set consumed_at = now()
   where user_id = v_user and phone = v_phone and consumed_at is null;

  v_code := lpad(floor(random() * 10000)::int::text, 4, '0');

  insert into public.phone_verifications (user_id, phone, code_hash, expires_at, ip_hash)
  values (
    v_user, v_phone, md5(v_code || v_salt),
    now() + interval '5 minutes',
    md5(coalesce(p_ip, '') || v_salt)
  );

  -- the only moment the code exists in the clear: on its way to the sender
  return v_code;
end;
$$;

comment on function public.request_phone_code(text, text) is
  'Issues a 4-digit code for the CALLER''s own account and returns it once, for the SMS sender. Only the hash is stored.';

create or replace function public.verify_phone_code(p_phone text, p_code text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_salt text;
  v_row  public.phone_verifications%rowtype;
  v_phone text := btrim(p_phone);
begin
  if v_user is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;

  select salt into v_salt from public.request_secrets limit 1;

  select * into v_row
    from public.phone_verifications
   where user_id = v_user and phone = v_phone and consumed_at is null
   order by created_at desc
   limit 1;

  if v_row.id is null then
    raise exception 'NO_CODE' using errcode = 'P0001';
  end if;
  if v_row.expires_at < now() then
    raise exception 'EXPIRED' using errcode = 'P0001';
  end if;
  if v_row.attempt_count >= 5 then
    raise exception 'TOO_MANY_ATTEMPTS' using errcode = 'P0001';
  end if;

  update public.phone_verifications
     set attempt_count = attempt_count + 1
   where id = v_row.id;

  if v_row.code_hash <> md5(btrim(p_code) || v_salt) then
    return false;
  end if;

  update public.phone_verifications set consumed_at = now() where id = v_row.id;

  -- the profile is written here, by a function that has just checked the
  -- code; `customers.phone_verified_at` is reachable no other way
  update public.customers
     set phone = v_phone, phone_verified_at = now()
   where id = v_user;

  return true;
end;
$$;

comment on function public.verify_phone_code(text, text) is
  'Checks a code against the caller''s own latest unused one and, on success, marks the number verified.';

revoke all on function public.request_phone_code(text, text) from public;
revoke all on function public.verify_phone_code(text, text)  from public;
grant execute on function public.request_phone_code(text, text) to authenticated;
grant execute on function public.verify_phone_code(text, text)  to authenticated;
