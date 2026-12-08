-- Staff management is a server-side service-role operation, never a public RPC.
-- Apply before removing the old perimeter. Existing staff rows are unchanged.
begin;
revoke all on function public.add_staff(uuid, text, text, text, text) from public, anon, authenticated;
revoke all on function public.set_staff_role(uuid, text, text) from public, anon, authenticated;
revoke all on function public.set_staff_active(uuid, boolean, text) from public, anon, authenticated;
revoke all on function public.log_staff_password_reset(uuid, text) from public, anon, authenticated;
grant execute on function public.add_staff(uuid, text, text, text, text) to service_role;
grant execute on function public.set_staff_role(uuid, text, text) to service_role;
grant execute on function public.set_staff_active(uuid, boolean, text) to service_role;
grant execute on function public.log_staff_password_reset(uuid, text) to service_role;
commit;
